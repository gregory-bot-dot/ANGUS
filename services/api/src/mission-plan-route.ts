
import { prepareMission } from "../../../packages/core/src/index.js";
import { getAvailableSkills } from "../../../packages/core/src/skills.js";
import { selectNextMissionAction } from "../../../packages/core/src/mission-orchestrator.js";
import { calculateMissionProgress } from "../../../packages/core/src/mission-progress.js";
import { buildAIHubMissionPlanningContext } from "./ai-hub-services.js";
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import { AIHubProvider } from "./providers/ai-hub.js";
import { ProviderError } from "./providers/provider-error.js";
import { parseAIPlannedMission } from "./mission-plan-parser.js";
import { buildMissionPlanInput } from "./mission-plan-builder.js";
import {
  saveMission,
  type MissionDatabase,
} from "./mission-store.js";
import {
  getProject,
  type ProjectDatabase,
} from "./project-store.js";
import type { AIProvider } from "./providers/types.js";

interface MissionPlanEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase & MissionDatabase & ProjectDatabase;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  AI_HUB_API_URL?: string;
  AI_HUB_SERVICE_TOKEN?: string;
}

const PATH = "/api/v1/missions/plan";
const MAX_BODY_BYTES = 40 * 1024;

function errorResponse(
  code: string,
  message: string,
  status: number
): Response {
  return Response.json(
    { status: "error", code, message },
    { status }
  );
}

function isValidShortVideoWorkflow(
  steps: Array<{ skillIds: string[]; dependsOn: number[] }>
): boolean {
  return steps.length === 4 &&
    steps[0].dependsOn.length === 0 &&
    steps[1].dependsOn.length === 1 &&
    steps[1].dependsOn[0] === 0 &&
    steps[1].skillIds.includes("recherche") &&
    steps[2].dependsOn.length === 1 &&
    steps[2].dependsOn[0] === 1 &&
    steps[3].dependsOn.length === 1 &&
    steps[3].dependsOn[0] === 2;
}

export async function handleMissionPlanRequest(
  request: Request,
  env: MissionPlanEnvironment
): Promise<Response | null> {
  const url = new URL(request.url);

  if (url.pathname !== PATH) {
    return null;
  }

  if (request.method !== "POST") {
    return errorResponse(
      "METHOD_NOT_ALLOWED",
      "Méthode non autorisée.",
      405
    );
  }

  const identity = await authenticateRequest(request, env);

  if (!identity) {
    return errorResponse(
      "UNAUTHORIZED",
      "Authentification requise.",
      401
    );
  }

  let context;

  try {
    context = await buildAuthenticatedContext(
      identity,
      env.DB
    );
  } catch {
    return errorResponse(
      "PERMISSIONS_UNAVAILABLE",
      "Impossible de vérifier les permissions.",
      503
    );
  }

  if (
    !context.permissions.includes("read") ||
    !context.permissions.includes("prepare")
  ) {
    return errorResponse(
      "FORBIDDEN",
      "Les permissions read et prepare sont nécessaires.",
      403
    );
  }

  let body: unknown;

  try {
    const rawBody = await request.text();

    if (
      new TextEncoder().encode(rawBody).byteLength >
      MAX_BODY_BYTES
    ) {
      return errorResponse(
        "INVALID_REQUEST",
        "Requête trop volumineuse.",
        413
      );
    }

    body = JSON.parse(rawBody);
  } catch {
    return errorResponse(
      "INVALID_REQUEST",
      "Corps JSON invalide.",
      400
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    typeof (body as Record<string, unknown>).message !== "string" ||
    !(body as { message: string }).message.trim()
  ) {
    return errorResponse(
      "INVALID_REQUEST",
      "Un objectif de mission est requis.",
      400
    );
  }

  const requestBody = body as Record<string, unknown>;
  const message = (requestBody.message as string).trim();

  let projectId: string | undefined;

  if (requestBody.projectId !== undefined) {
    if (
      typeof requestBody.projectId !== "string" ||
      !requestBody.projectId.trim()
    ) {
      return errorResponse(
        "INVALID_PROJECT_ID",
        "Identifiant de projet invalide.",
        400
      );
    }

    projectId = requestBody.projectId.trim();

    try {
      const project = await getProject(
        env.DB,
        identity.userId,
        projectId
      );

      if (!project) {
        return errorResponse(
          "PROJECT_NOT_FOUND",
          "Projet introuvable ou inaccessible.",
          404
        );
      }
    } catch {
      return errorResponse(
        "PROJECT_LOOKUP_FAILED",
        "Impossible de vérifier le projet demandé.",
        503
      );
    }
  }

  // La préparation d’une mission ne doit jamais proposer des compétences
  // qui peuvent modifier des données ou déclencher une action sensible.
  const skills = getAvailableSkills(context.permissions).filter((skill) =>
    skill.permissions.every((permission) =>
      permission === "read" || permission === "prepare"
    ) && skill.tools.every((toolId) => toolId === "web.search")
  );
  const allowedSkillIds = skills.map((skill) => skill.id);

  const planningContext = await buildAIHubMissionPlanningContext(message, env);
  const isShortVideoMission = /vidéo|video|tiktok|reels|shorts|format vertical|60\s*(?:s|secondes)/i.test(message);
  const videoWorkflowInstructions = isShortVideoMission
    ? [
        "",
        "WORKFLOW VIDÉO COURTE — OBLIGATOIRE :",
        "Crée exactement quatre étapes visibles, dans cet ordre, avec une seule étape par phase et des dépendances strictement séquentielles :",
        "1. Préparation et cadrage : comprendre le sujet, le public, la durée, les plateformes et les livrables. Aucun développement scientifique inutile.",
        "2. Recherche documentaire : ANGUS recherche lui-même les sources fiables avec Tavily, rassemble les faits utiles, distingue faits établis et hypothèses et conserve les titres et URL exactes des sources.",
        "3. Création du contenu : produire un script grand public fluide et captivant ainsi qu'un storyboard/découpage adapté à la durée demandée.",
        "4. Vérification finale et livraison : contrôler les faits et les sources, la distinction faits/hypothèses, la durée et la simplicité du script, puis réunir le dossier final.",
        "La phase 2 doit inclure la compétence « recherche » et utiliser l'outil Web autorisé. Les phases 1, 3 et 4 ne doivent pas relancer une recherche déjà effectuée, sauf lacune factuelle précise.",
        "Ne crée pas de sous-étapes supplémentaires. Regroupe les tâches internes dans la description de leur phase. La phase 4 est l'unique vérification globale finale.",
        "Évite le jargon, les longues explications et l'accumulation de chiffres : quelques faits fiables suffisent pour une vidéo grand public.",
      ]
    : [];
  const providerRequest = {
    message: [
      message,
      "",
      "RÈGLES D'AUTONOMIE ANGUS — PLANIFICATION :",
      "Ne demande jamais à l'utilisateur de fournir des sources, références, liens, articles, publications ou données documentaires. ANGUS effectuera lui-même les recherches Web pendant les étapes de la mission.",
      "Ne transforme jamais un besoin de recherche documentaire en question de clarification. Prévois les étapes de recherche nécessaires dans le plan.",
      "N'utilise clarificationQuestions que lorsqu'une information personnelle ou une décision de l'utilisateur est réellement indispensable pour commencer la mission et ne peut pas être raisonnablement déduite du contexte.",
      ...videoWorkflowInstructions,
    ].join("\n"),
    mode: "mission_plan" as const,
    skills,
    ...(planningContext ? { webSearchContext: planningContext } : {}),
  };

  let rawPlan: string;
  let activeProvider: AIProvider;

  try {
    const provider = new AIHubProvider(env, identity.userId);
    activeProvider = provider;
    rawPlan = await provider.generate(providerRequest);
  } catch (error) {
    const diagnostic = error instanceof ProviderError && error.detail
      ? " Diagnostic : " + error.detail
      : "";
    return errorResponse(
      "AI_PROVIDER_UNAVAILABLE",
      "Le moteur IA géré par AI HUB est momentanément indisponible." + diagnostic,
      502
    );
  }

  let parsed;

  try {
    parsed = parseAIPlannedMission(
      rawPlan,
      allowedSkillIds
    );
  } catch {
    return errorResponse(
      "INVALID_AI_PLAN",
      "ANGUS n'a pas produit un plan exploitable.",
      502
    );
  }

  if (parsed.status === "clarification") {
    return Response.json({
      status: "clarification",
      questions: parsed.questions,
      metadata: {
        provider: activeProvider.id,
        model: activeProvider.model,
      },
    });
  }

  if (
    isShortVideoMission &&
    !isValidShortVideoWorkflow(parsed.plan.steps)
  ) {
    return errorResponse(
      "INVALID_AI_PLAN",
      "Le plan vidéo doit contenir exactement quatre phases séquentielles, avec la recherche documentaire en phase 2. Relance la préparation.",
      502
    );
  }

  let mission;

  try {
    const input = buildMissionPlanInput(
      parsed.plan,
      {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      }
    );

    const preparedMission = prepareMission(input, context);

    mission = projectId
      ? { ...preparedMission, projectId }
      : preparedMission;
  } catch {
    return errorResponse(
      "MISSION_PLAN_REJECTED",
      "Le plan ne respecte pas les compétences ou permissions disponibles.",
      403
    );
  }

  try {
    await saveMission(
      env.DB,
      identity.userId,
      mission
    );
  } catch {
    return errorResponse(
      "MISSION_STORAGE_UNAVAILABLE",
      "La mission a été préparée mais n'a pas pu être enregistrée. Réessaie.",
      503
    );
  }

  return Response.json(
    {
      status: "success",
      mission,
      nextAction: selectNextMissionAction(mission),
      progress: calculateMissionProgress(mission),
      metadata: {
        stage: "mission-planned",
        provider: activeProvider.id,
        model: activeProvider.model,
        persisted: true,
        executed: false,
      },
    },
    { status: 201 }
  );
}
