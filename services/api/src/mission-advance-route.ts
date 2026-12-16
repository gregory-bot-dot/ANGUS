
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import {
  getMission,
  type MissionDatabase,
} from "./mission-store.js";
import {
  selectNextMissionAction,
  calculateMissionProgress,
} from "../../../packages/core/src/index.js";
import {
  executeMissionStepWithAI,
  type MissionStepAIExecutionDatabase,
} from "./mission-step-ai-executor.js";
import {
  createAIProvider,
  createFallbackProvider,
} from "./providers/factory.js";

interface MissionAdvanceEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase
    & MissionDatabase
    & MissionStepAIExecutionDatabase;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
}

const ROUTE_PATTERN =
  /^\/api\/v1\/missions\/([^/]+)\/advance$/;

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

export async function handleMissionAdvanceRequest(
  request: Request,
  env: MissionAdvanceEnvironment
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

  try {
    missionId = decodeURIComponent(match[1]);
  } catch {
    return jsonError(
      "INVALID_MISSION_ID",
      "Identifiant de mission invalide.",
      400
    );
  }

  if (
    !missionId.trim() ||
    missionId.length > 128 ||
    missionId.includes("/")
  ) {
    return jsonError(
      "INVALID_MISSION_ID",
      "Identifiant de mission invalide.",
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
    const mission = await getMission(
      env.DB,
      identity.userId,
      missionId
    );

    if (!mission) {
      return jsonError(
        "NOT_FOUND",
        "Mission introuvable.",
        404
      );
    }

    const decision = selectNextMissionAction(mission);

    if (decision.action !== "execute") {
      return Response.json({
        status: "success",
        outcome: decision.action,
        missionId,
        nextAction: decision,
        progress: calculateMissionProgress(mission),
      });
    }

    const step = mission.steps.find(
      (item) => item.id === decision.stepId
    );

    if (!step) {
      return jsonError(
        "INVALID_MISSION_STEP",
        "Étape introuvable dans la mission.",
        409
      );
    }

    if (
      step.requiredPermissions.some(
        (permission) =>
          permission === "modify" ||
          permission === "sensitive"
      )
    ) {
      return Response.json({
        status: "success",
        outcome: "action_execution_required",
        missionId,
        stepId: step.id,
        message:
          "Cette étape nécessite le circuit d'approbation des actions.",
        nextAction: {
          action: "action_execution_required",
          stepId: step.id,
        },
        progress: calculateMissionProgress(mission),
      });
    }

    const provider = createAIProvider(env);
    const fallbackProvider = createFallbackProvider(env);

    const execution = await executeMissionStepWithAI(
      env.DB,
      {
        missionId,
        stepId: step.id,
        userId: identity.userId,
        permissions: context.permissions,
        preparationOnly: true,
      },
      provider,
      fallbackProvider
    );

    if (execution.status === "not_found") {
      return jsonError(
        "NOT_FOUND",
        "Mission ou étape introuvable.",
        404
      );
    }

    if (execution.status === "not_ready") {
      return jsonError(
        "STEP_NOT_READY",
        execution.reason,
        409
      );
    }

    const updatedMission = await getMission(
      env.DB,
      identity.userId,
      missionId
    );

    if (!updatedMission) {
      return jsonError(
        "NOT_FOUND",
        "Mission introuvable après exécution.",
        404
      );
    }

    return Response.json({
      status: "success",
      outcome:
        execution.status === "completed"
          ? "step_completed"
          : "step_failed",
      missionId,
      stepId: execution.stepId,
      ...(execution.status === "completed"
        ? { result: execution.result }
        : { error: execution.error }),
      mission: updatedMission,
      nextAction: selectNextMissionAction(updatedMission),
      progress: calculateMissionProgress(updatedMission),
    });
  } catch {
    return jsonError(
      "MISSION_ADVANCE_FAILED",
      "Impossible de faire avancer cette mission.",
      500
    );
  }
}
