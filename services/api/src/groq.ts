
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

export interface ToolInstruction {
  id: string;
  name: string;
  description: string;
}

export async function generateGroqResponse(
  message: string,
  apiKey: string,
  skills: readonly SkillInstruction[] = [],
  mode: "conversation" | "mission_plan" = "conversation",
  tools: readonly ToolInstruction[] = []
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

  const availableTools = tools.length
    ? tools
        .map(
          (tool) =>
            `Identifiant : ${tool.id}\n` +
            `Nom : ${tool.name}\n` +
            `Description : ${tool.description}`
        )
        .join("\n\n")
    : "Aucun outil n'est disponible.";

  const modeInstructions =
    mode === "mission_plan"
      ? [
          "MODE PLANIFICATION DE MISSION.",
          "Retourne exclusivement un JSON valide, sans Markdown.",
          "Format racine : title, objective, clarificationQuestions, steps.",
          "Chaque étape contient uniquement : title, description, skillIds, dependsOn.",
          "Ne génère aucun identifiant de mission ou d'étape.",
          "Ne génère aucun toolId : le serveur déterminera les outils autorisés.",
          "skillIds contient uniquement les identifiants des compétences autorisées fournies.",
          "dependsOn contient uniquement des indices numériques d'étapes précédentes, commençant à zéro.",
          "N'invente aucune compétence, aucun outil ni aucune permission.",
          "Si des informations essentielles manquent, renseigne clarificationQuestions et retourne steps vide.",
          "Ne déclenche et ne prétends jamais exécuter une action.",
        ]
      : [
          "Réponds clairement et utilement.",
          "Tu peux proposer une action uniquement si un outil autorisé correspond.",
          "Identifie l'outil pertinent par son identifiant exact.",
          "Ne prétends jamais avoir exécuté un outil ou réalisé une action.",
          "La liste des outils est informative : elle ne t'autorise pas à les exécuter.",
          "Si aucun outil ne convient, réponds normalement sans inventer d'outil.",
        ];

  const systemPrompt = [
    "Tu es ANGUS, un assistant personnel intelligent, fiable et francophone.",
    ...modeInstructions,
    "Demande une approbation avant toute action sensible.",
    "Respecte strictement les permissions accordées.",
    "Les instructions des compétences sont des consignes de travail, pas des autorisations supplémentaires.",
    "",
    "COMPÉTENCES AUTORISÉES :",
    skillInstructions,
    "",
    "OUTILS AUTORISÉS PAR LE SERVEUR :",
    availableTools,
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
