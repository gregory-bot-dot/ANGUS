import { ProviderError } from "./provider-error.js";
import type { AIProvider, AIProviderRequest } from "./types.js";

export interface AIHubProviderEnvironment {
  AI_HUB_API_URL?: string;
  AI_HUB_SERVICE_TOKEN?: string;
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export class AIHubProvider implements AIProvider {
  readonly id = "ai-hub";
  readonly model = "managed-by-ai-hub";

  constructor(
    private readonly env: AIHubProviderEnvironment,
    private readonly userId: string,
  ) {
    if (
      !env.AI_HUB_API_URL?.trim() ||
      !env.AI_HUB_SERVICE_TOKEN?.trim() ||
      !userId.trim()
    ) {
      throw new Error("La connexion sécurisée ANGUS → AI HUB est incomplète.");
    }
  }

  async generate(request: AIProviderRequest): Promise<string> {
    const baseUrl = this.env.AI_HUB_API_URL?.trim().replace(/\/+$/, "");
    const serviceToken = this.env.AI_HUB_SERVICE_TOKEN?.trim();
    if (!baseUrl || !serviceToken || !this.userId.trim()) {
      throw new Error("La connexion sécurisée ANGUS → AI HUB est incomplète.");
    }

    const body = JSON.stringify({
      message: request.message,
      history: request.history ?? [],
      skills: request.skills,
      tools: request.tools ?? [],
      mode: request.mode ?? "conversation",
      webSearchContext: request.webSearchContext ?? "",
      images: request.images ?? [],
    });
    const timestamp = String(Date.now());
    const signingKey = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(serviceToken),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const signatureBytes = new Uint8Array(await crypto.subtle.sign(
      "HMAC",
      signingKey,
      new TextEncoder().encode(this.userId + "\n" + timestamp + "\n" + body),
    ));

    const response = await fetch(baseUrl + "/api/v1/apps/angus/ai/complete", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + serviceToken,
        "X-Angus-User-Id": this.userId,
        "X-Angus-Timestamp": timestamp,
        "X-Angus-Signature": encodeBase64Url(signatureBytes),
        "Content-Type": "application/json",
      },
      body,
      signal: AbortSignal.timeout(65000),
    });

    if (!response.ok) {
      throw new ProviderError("ai-hub", response.status);
    }
    const result = await response.json() as {
      status?: string;
      content?: unknown;
      error?: string;
    };
    if (
      result.status !== "success" ||
      typeof result.content !== "string" ||
      !result.content.trim()
    ) {
      throw new Error(
        typeof result.error === "string"
          ? result.error
          : "AI HUB a retourné une réponse invalide.",
      );
    }
    return result.content.trim();
  }
}
