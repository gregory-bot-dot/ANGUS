
import type {
  AIProvider,
  AIProviderRequest,
} from "./types.js";
import { ProviderError } from "./provider-error.js";

interface OpenRouterResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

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
              `Identifiant : ${skill.id ?? "non fourni"}\n` +
              `Compétence : ${skill.name}\n` +
              `Description : ${skill.description}\n` +
              `Instructions : ${skill.instructions}`
          )
          .join("\n\n")
      : "Aucune compétence spécialisée n'est disponible.";

    
  const modeInstructions =
    request.mode === "mission_plan"
      ? [
          "MODE PLANIFICATION DE MISSION.",

          "Retourne exclusivement un JSON valide, sans Markdown.",

          "Format racine : title, objective, clarificationQuestions, steps.",
          "Respecte exactement ce modèle JSON : {\"title\":\"Titre\",\"objective\":\"Objectif\",\"clarificationQuestions\":[],\"steps\":[{\"title\":\"Étape\",\"description\":\"Description\",\"skillIds\":[],\"dependsOn\":[]}]}.",
          "Si une clarification est nécessaire, retourne le même objet avec clarificationQuestions contenant les questions et steps vide.",
          "N’ajoute aucune propriété, aucun commentaire, aucun bloc Markdown ni texte avant ou après le JSON.",

          "Chaque étape contient uniquement : title, description, skillIds, dependsOn.",

          "Ne génère aucun identifiant de mission ou d'étape.",

          "Ne génère aucun toolId : le serveur déterminera les outils autorisés.",

          "skillIds contient uniquement les identifiants des compétences autorisées fournies.",

          "dependsOn contient uniquement des indices numériques d'étapes précédentes, commençant à zéro.",

          "N'invente aucune compétence, aucun outil ni aucune permission.",

          "Ne demande pas de précisions pour des valeurs déductibles : date relative depuis le contexte temporel, fuseau par défaut Europe/Paris, température °C, vent km/h, et coordonnées via géocodage d’une ville nommée.",
          "N’invente jamais les paramètres d’une API : respecte les contrats et schémas de services fournis dans le contexte de planification.",
          "Si un service autorisé sait résoudre une information (par exemple géocoder une ville), planifie cet appel au lieu de demander cette information à l’utilisateur.",
          "Si une information réellement indispensable reste impossible à déduire ou à obtenir via un service autorisé, renseigne clarificationQuestions et retourne steps vide.",

          "Ne déclenche et ne prétends jamais exécuter une action.",

        ]

      : [

          "Réponds clairement et utilement.",

          "Tu peux proposer des actions, mais ne prétends jamais les avoir exécutées.",

        ];


    const systemPrompt = [
      "Tu es ANGUS, un assistant personnel intelligent, fiable et francophone.",
      ...modeInstructions,
      ...(request.mode === "mission_plan" && request.webSearchContext ? [
        "CONTEXTE DE PLANIFICATION ET REGISTRE AI HUB.",
        "Les services listés sont les seuls services AI Hub vérifiés comme autorisés pour ANGUS.",
        "Utilise leurs descriptions et schémas exacts pour construire les étapes ; n’invente aucun service ni paramètre.",
        "Ne demande pas à l’utilisateur des paramètres techniques qu’ANGUS peut déduire ou obtenir via un service autorisé.",
        request.webSearchContext,
      ] : []),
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
  ...(request.history ?? []),
  {
    role: "user",
    content: request.message,
  },
],

          ...(request.mode === "mission_plan" ? { response_format: { type: "json_object" } } : {}),
          temperature: request.mode === "mission_plan" ? 0.2 : 0.7,
          max_tokens: request.mode === "mission_plan" ? 2500 : 1200,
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
