import { ProviderError } from "./provider-error.js";
import type { AIProvider, AIProviderRequest } from "./types.js";

export interface AIHubProviderEnvironment {
  AI_HUB_API_URL?: string;
  AI_HUB_SERVICE_TOKEN?: string;
}

export class AIHubProvider implements AIProvider {
  readonly id = "ai-hub";
  readonly model = "managed-by-ai-hub";

  constructor(
    private readonly env: AIHubProviderEnvironment,
    private readonly firebaseIdToken: string,
  ) {}

  async generate(request: AIProviderRequest): Promise<string> {
    const baseUrl = this.env.AI_HUB_API_URL?.trim().replace(/\/+$/, "");
    const serviceToken = this.env.AI_HUB_SERVICE_TOKEN?.trim();
    if (!baseUrl || !serviceToken || !this.firebaseIdToken.trim()) {
      throw new Error("La connexion sécurisée ANGUS → AI HUB est incomplète.");
    }

    const response = await fetch(baseUrl + "/api/v1/apps/angus/ai/complete", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + serviceToken,
        "X-Firebase-ID-Token": this.firebaseIdToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: request.message,
        history: request.history ?? [],
        skills: request.skills,
        tools: request.tools ?? [],
        mode: request.mode ?? "conversation",
        webSearchContext: request.webSearchContext ?? "",
      }),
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
