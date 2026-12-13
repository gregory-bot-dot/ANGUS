
interface GroqResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

import { ProviderError } from "./providers/provider-error.js";

export interface SkillInstruction {
  id?: string;
  name: string;
  description: string;
  instructions: string;
}

export async function generateGroqResponse(
  message: string,
  apiKey: string,
  skills: readonly SkillInstruction[] = [],
  mode: "conversation" | "mission_plan" = "conversation"
): Promise<string> {
  const skillInstructions = skills.length
    ? skills
        .map(
          (skill) =>
            `Identifiant : ${skill.id ?? "non fourni"}\n` +
            `Compétence : ${skill.name}\n` +
            `Description : ${skill.description}\n` +
            `Instructions : ${skill.instructions}`
        )
        .join("\n\n")
    : "Aucune compétence spécialisée n'est disponible.";

  
  const modeInstructions =
    mode === "mission_plan"
      ? [
          "MODE PLANIFICATION DE MISSION.",
          "Retourne exclusivement un JSON valide, sans Markdown.",
          "Format racine : title, objective, clarificationQuestions, steps.",
          "Chaque étape contient obligatoirement : id, title, description, skillIds, toolIds, dependsOn.",
          "Chaque id d'étape doit être unique.",
          "skillIds contient uniquement les identifiants des compétences autorisées.",
          "toolIds contient uniquement les outils explicitement déclarés par ces compétences. Si aucun outil n'est nécessaire, retourne [].",
          "dependsOn contient les identifiants des étapes préalables, jamais des indices.",
          "N'invente aucun identifiant, outil ou permission.",
          "Si des informations essentielles manquent, renseigne clarificationQuestions et retourne steps vide.",
          "Ne déclenche et ne prétends jamais exécuter une action.",
        ]
      : [
          "Réponds clairement et utilement.",
          "Tu peux proposer des actions, mais ne prétends jamais les avoir exécutées.",
        ];


  const systemPrompt = [
    "Tu es ANGUS, un assistant personnel intelligent, fiable et francophone.",
    ...modeInstructions,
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
