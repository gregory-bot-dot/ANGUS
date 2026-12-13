
interface GroqResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}
import { ProviderError } from "./providers/provider-error.js";
export interface SkillInstruction {
  name: string;
  description: string;
  instructions: string;
}

export async function generateGroqResponse(
  message: string,
  apiKey: string,
  skills: readonly SkillInstruction[] = []
): Promise<string> {
  mode: "conversation" | "mission_plan" = "conversation"
  const skillInstructions = skills.length
    ? skills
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
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        messages: [
          {
            role: "system",
            content: systemPrompt,
          },
          {
            role: "user",
            content: message,
          },
        ],
        temperature: 0.7,
        max_tokens: 1200,
      }),
      signal: AbortSignal.timeout(30000),
    }
  );

  if (!response.ok) {
  throw new ProviderError("groq", response.status);
}

  const data = await response.json() as GroqResponse;
  const content = data.choices?.[0]?.message?.content?.trim();

  if (!content) {
    throw new Error("Groq returned an empty response");
  }

  return content;
}
