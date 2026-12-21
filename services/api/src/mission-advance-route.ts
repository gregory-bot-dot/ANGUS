
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import type { ProviderConnectionDatabase } from "./provider-connection-store.js";
import { createUserAIProviders } from "./provider-registry.js";
import {
  getMission,
  type MissionDatabase,
} from "./mission-store.js";
import {
  selectNextMissionAction,
  calculateMissionProgress,
  planMissionAgents,
} from "../../../packages/core/src/index.js";
import {
  executeMissionStepWithAI,
  type MissionStepAIExecutionDatabase,
} from "./mission-step-ai-executor.js";

interface MissionAdvanceEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase
    & MissionDatabase
    & MissionStepAIExecutionDatabase
    & ProviderConnectionDatabase;
  AI_PROVIDER_ENCRYPTION_KEY?: string;
}

const ROUTE_PATTERN =
  /^\/api\/v1\/missions\/([^/]+)\/advance$/;

const MAX_STEPS_PER_ADVANCE = 5;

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
    let mission = await getMission(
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

    // Le planificateur choisit automatiquement les agents.
    // Cette étape ne déclenche aucune action sensible.
    const agentPlan = planMissionAgents(
      mission,
      context.permissions
    );

    if (!agentPlan.valid) {
      return jsonError(
        "AGENT_PLAN_INVALID",
        agentPlan.errors.join(" "),
        409
      );
    }

    const processedStepIds: string[] = [];

    const processedSteps: Array<{
      stepId: string;
      status: "completed" | "failed";
      result?: unknown;
      error?: string;
    }> = [];

    let lastExecution:
      Awaited<ReturnType<typeof executeMissionStepWithAI>>
      | null = null;

    let stopOutcome: string | null = null;
    let stopAction: unknown = null;

    let provider:
      import("./providers/types.js").AIProvider | null = null;

    let fallbackProvider:
      import("./providers/types.js").AIProvider | null = null;

    for (
      let index = 0;
      index < MAX_STEPS_PER_ADVANCE;
      index += 1
    ) {
      const decision = selectNextMissionAction(mission);

      if (decision.action !== "execute") {
        stopOutcome = decision.action;
        stopAction = decision;
        break;
      }

      if (processedStepIds.includes(decision.stepId)) {
        stopOutcome = "blocked";
        stopAction = {
          action: "blocked",
          reason:
            "Une étape déjà traitée a été sélectionnée à nouveau. Arrêt de sécurité.",
        };
        break;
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

      // Les étapes sensibles restent dans leur circuit
      // d'approbation existant.
      if (
        step.requiredPermissions.some(
          (permission) =>
            permission === "modify" ||
            permission === "sensitive"
        )
      ) {
        stopOutcome = "action_execution_required";
        stopAction = {
          action: "action_execution_required",
          stepId: step.id,
        };
        break;
      }

      const assignment = agentPlan.assignments?.find(
        (item) => item.stepId === step.id
      );

      if (!assignment) {
        return jsonError(
          "AGENT_ASSIGNMENT_MISSING",
          `Aucun agent autorisé n'a été attribué à l'étape ${step.id}.`,
          409
        );
      }

      if (!provider) {
        const selectedProviders = await createUserAIProviders(
          env.DB,
          identity.userId,
          env
        );

        provider = selectedProviders.primary;
        fallbackProvider = selectedProviders.fallback;
      }

      const execution = await executeMissionStepWithAI(
        env.DB,
        {
          missionId,
          stepId: step.id,
          userId: identity.userId,
          permissions: context.permissions,
          agentId: assignment.agentId,
          preparationOnly: true,
          verifyResult: true,
        },
        provider,
        fallbackProvider
      );

      lastExecution = execution;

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

      processedStepIds.push(step.id);

      if (execution.status === "failed") {
        processedSteps.push({
          stepId: execution.stepId,
          status: "failed",
          error: execution.error,
        });
      } else {
        processedSteps.push({
          stepId: execution.stepId,
          status: "completed",
          result: execution.result,
        });
      }

      mission = await getMission(
        env.DB,
        identity.userId,
        missionId
      );

      if (!mission) {
        return jsonError(
          "NOT_FOUND",
          "Mission introuvable après exécution.",
          404
        );
      }

      if (execution.status === "failed") {
        stopOutcome = "step_failed";
        break;
      }
    }

    const nextAction = selectNextMissionAction(mission);

    if (processedSteps.length === 0) {
      return Response.json({
        status: "success",
        outcome: stopOutcome ?? nextAction.action,
        missionId,
        nextAction: stopAction ?? nextAction,
        progress: calculateMissionProgress(mission),
      });
    }

    let outcome: string;

    if (lastExecution?.status === "failed") {
      outcome = "step_failed";
    } else if (nextAction.action === "completed") {
      outcome = "mission_completed";
    } else if (
      processedSteps.length >= MAX_STEPS_PER_ADVANCE &&
      nextAction.action === "execute"
    ) {
      outcome = "step_limit_reached";
    } else if (
      stopOutcome &&
      stopOutcome !== "execute"
    ) {
      outcome = stopOutcome;
    } else if (processedSteps.length === 1) {
      outcome = "step_completed";
    } else {
      outcome = "steps_completed";
    }

    return Response.json({
      status: "success",
      outcome,
      missionId,
      processedSteps,
      processedStepIds,
      mission,
      nextAction: stopAction ?? nextAction,
      progress: calculateMissionProgress(mission),
      executionLimit: MAX_STEPS_PER_ADVANCE,
    });
  } catch {
    return jsonError(
      "MISSION_ADVANCE_FAILED",
      "Impossible de faire avancer cette mission.",
      500
    );
  }
}
