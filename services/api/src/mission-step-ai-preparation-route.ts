
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import type { ProviderConnectionDatabase } from "./provider-connection-store.js";
import { searchWithTavily } from "./tavily-search.js";
import type { MissionDatabase } from "./mission-store.js";
import { createUserAIProviders } from "./provider-registry.js";
import {
  executeMissionStepWithAI,
  type MissionStepAIExecutionDatabase,
} from "./mission-step-ai-executor.js";

interface MissionStepAIPreparationEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase
    & MissionDatabase
    & MissionStepAIExecutionDatabase
    & ProviderConnectionDatabase;
  AI_PROVIDER_ENCRYPTION_KEY?: string;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
}

const ROUTE_PATTERN =
  /^\/api\/v1\/missions\/([^/]+)\/steps\/([^/]+)\/execute-ai$/;

function jsonError(
  code: string,
  message: string,
  status: number
): Response {
  return Response.json(
    { status: "error", code, message },
    { status }
  );
}

export async function handleMissionStepAIPreparationRequest(
  request: Request,
  env: MissionStepAIPreparationEnvironment
): Promise<Response | null> {
  const match = new URL(request.url).pathname.match(
    ROUTE_PATTERN
  );

  if (!match) {
    return null;
  }

  if (request.method !== "POST") {
    return jsonError(
      "METHOD_NOT_ALLOWED",
      "Méthode non autorisée.",
      405
    );
  }

  let missionId: string;
  let stepId: string;

  try {
    missionId = decodeURIComponent(match[1]);
    stepId = decodeURIComponent(match[2]);
  } catch {
    return jsonError(
      "INVALID_IDENTIFIER",
      "Identifiant de mission ou d'étape invalide.",
      400
    );
  }

  if (
    !missionId.trim() ||
    !stepId.trim() ||
    missionId.length > 128 ||
    stepId.length > 128 ||
    missionId.includes("/") ||
    stepId.includes("/")
  ) {
    return jsonError(
      "INVALID_IDENTIFIER",
      "Identifiant de mission ou d'étape invalide.",
      400
    );
  }

  const identity = await authenticateRequest(request, env);

  if (!identity) {
    return jsonError(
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
    return jsonError(
      "PERMISSIONS_UNAVAILABLE",
      "Impossible de vérifier les permissions.",
      503
    );
  }

  if (
    !context.permissions.includes("read") ||
    !context.permissions.includes("prepare")
  ) {
    return jsonError(
      "FORBIDDEN",
      "Les permissions read et prepare sont nécessaires.",
      403
    );
  }

  try {
    const { primary: provider, fallback: fallbackProvider } =
      await createUserAIProviders(env.DB, identity.userId, env);

    const result = await executeMissionStepWithAI(
      env.DB,
      {
        missionId,
        stepId,
        userId: identity.userId,
        permissions: context.permissions,
        preparationOnly: true,
        searchWeb: (query, options) => searchWithTavily(
          env.DB,
          identity.userId,
          env,
          query,
          options
        ),
      },
      provider,
      fallbackProvider
    );

    if (result.status === "completed") {
      return Response.json({
        status: "success",
        execution: "prepared",
        missionId: result.missionId,
        stepId: result.stepId,
        result: result.result,
      });
    }

    if (result.status === "needs_input") {
      return Response.json({
        status: "success",
        execution: "awaiting_input",
        missionId: result.missionId,
        stepId: result.stepId,
        questions: result.questions,
      });
    }

    if (result.status === "not_found") {
      return jsonError(
        "NOT_FOUND",
        "Mission ou étape introuvable.",
        404
      );
    }

    if (result.status === "not_ready") {
      return jsonError(
        "PREPARATION_NOT_ALLOWED",
        result.reason,
        409
      );
    }

    return jsonError(
      "PREPARATION_FAILED",
      result.error,
      502
    );
  } catch {
    return jsonError(
      "AI_PROVIDER_UNAVAILABLE",
      "Le moteur IA est momentanément indisponible.",
      502
    );
  }
}
