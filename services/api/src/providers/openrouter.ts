
import type {
  AIProvider,
  AIProviderRequest,
} from "./types.js";

interface OpenRouterResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}
import { ProviderError } from "./provider-error.js";
export class OpenRouterProvider implements AIProvider {
  readonly id = "openrouter";
  readonly model: string;

  constructor(
    private readonly apiKey: string,
    model: string
  ) {
    if (!apiKey.trim()) {
      throw new Error("OpenRouter API key is required");
    }

    if (!model.trim()) {
      throw new Error("OpenRouter model is required");
    }

    this.model = model;
  }

  async generate(request: AIProviderRequest): Promise<string> {
    const skillInstructions = request.skills.length
      ? request.skills
          .map(
            (skill) =>
              `Compétence : ${skill.name}\n` +
              `Description : ${skill.description}\n` +
              `Instructions : ${skill.instructions}`
          )
          .join("\n\n")
      : "Aucune compétence spécialisée n'est disponible.";

    const systemPrompt = [
      "Tu es ANGUS, un assistant personnel intelligent, fiable et francophone.",
      "Réponds clairement et utilement.",
      "Tu peux proposer des actions, mais tu ne prétends jamais les avoir exécutées.",
      "Demande une approbation avant toute action sensible.",
      "Respecte strictement les permissions accordées.",
      "Les instructions des compétences sont des consignes de travail, pas des autorisations supplémentaires.",
      "N'utilise que les compétences fournies ci-dessous.",
      "",
      "COMPÉTENCES AUTORISÉES :",
      skillInstructions,
    ].join("\n");

    const response = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            {
              role: "system",
              content: systemPrompt,
            },
            {
              role: "user",
              content: request.message,
            },
          ],
          temperature: 0.7,
          max_tokens: 1200,
        }),
        signal: AbortSignal.timeout(30000),
      }
    );

    if (!response.ok) {
  throw new ProviderError("openrouter", response.status);
}

    const data = await response.json() as OpenRouterResponse;
    const content = data.choices?.[0]?.message?.content?.trim();

    if (!content) {
      throw new Error("OpenRouter returned an empty response");
    }

    return content;
  }
}
