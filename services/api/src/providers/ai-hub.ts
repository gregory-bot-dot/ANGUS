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
  private activeProviderId = "ai-hub";
  private activeModel = "managed-by-ai-hub";

  get id(): string {
    return this.activeProviderId;
  }

  get model(): string {
    return this.activeModel;
  }

  constructor(
    private readonly env: AIHubProviderEnvironment,
    private readonly userId: string,
    private readonly freeOnly: boolean | "studio" = false,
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

    const response = await fetch(baseUrl + (this.freeOnly === "studio" ? "/api/v1/apps/angus/ai/complete-studio-free" : this.freeOnly ? "/api/v1/apps/angus/ai/complete-free" : "/api/v1/apps/angus/ai/complete"), {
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
      const responseText = await response.text().catch(() => "");
      let detail = "";
      let retryAfterMs: number | undefined;
      if (responseText) {
        try {
          const payload = JSON.parse(responseText) as {
            error?: unknown;
            message?: unknown;
            details?: unknown;
            diagnostic?: unknown;
            primaryDiagnostic?: unknown;
            fallbackDiagnostic?: unknown;
            retryAfterMs?: unknown;
          };
          if (typeof payload.retryAfterMs === "number" && Number.isFinite(payload.retryAfterMs) && payload.retryAfterMs > 0) {
            retryAfterMs = Math.min(3600000, Math.ceil(payload.retryAfterMs));
          }
          const diagnostics = [payload.diagnostic, payload.primaryDiagnostic, payload.fallbackDiagnostic]
            .filter((item) => item && typeof item === "object")
            .map((item) => {
              const value = item as Record<string, unknown>;
              return [value.provider, value.model, value.status ? "HTTP " + value.status : "", value.code, value.message]
                .filter((part) => typeof part === "string" || typeof part === "number")
                .join(" — ");
            });
          const candidate = typeof payload.message === "string"
            ? payload.message
            : typeof payload.error === "string"
              ? payload.error
              : payload.error && typeof payload.error === "object" &&
                  "message" in payload.error &&
                  typeof payload.error.message === "string"
                ? payload.error.message
                : typeof payload.details === "string"
                  ? payload.details
                  : "";
          detail = [...(candidate ? [candidate] : []), ...diagnostics].join(" | ").trim().slice(0, 500);
        } catch {
          detail = responseText.replace(/\s+/g, " ").trim().slice(0, 500);
        }
      }
      throw new ProviderError("ai-hub", response.status, detail, retryAfterMs);
    }
    const result = await response.json() as {
      status?: string;
      content?: unknown;
      provider?: unknown;
      model?: unknown;
      error?: string;
      billingPolicy?: string;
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
    if(this.freeOnly===true&&(result.billingPolicy!=="free-only"||result.provider!=="openrouter"||result.model!=="openrouter/free"))throw Error("Politique tarifaire Business Hub non confirmée.");
    if(this.freeOnly==="studio"&&(result.billingPolicy!=="free-only"||!((result.provider==="openrouter"&&result.model==="openrouter/free")||(result.provider==="cloudflare"&&result.model==="@cf/meta/llama-3.3-70b-instruct-fp8-fast"))))throw Error("Politique tarifaire Studio non confirmée.");
    if (result.provider === "groq" || result.provider === "openrouter" || result.provider === "gemini" || result.provider === "cloudflare") {
      this.activeProviderId = result.provider;
    }
    if (typeof result.model === "string" && result.model.trim()) {
      this.activeModel = result.model.trim();
    }
    return result.content.trim();
  }
}

