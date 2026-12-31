
import { authenticateRequest } from "./auth.js";
import type { AuthenticatedIdentity } from "../../../packages/contracts/src/index.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import type { ProviderConnectionDatabase } from "./provider-connection-store.js";
import { AIHubProvider } from "./providers/ai-hub.js";
import { searchWithTavily } from "./tavily-search.js";
import { createAIHubResearch } from "./ai-hub-research.js";
import { buildAIHubServiceContext } from "./ai-hub-services.js";
import {
  getMission,
  type MissionDatabase,
} from "./mission-store.js";
import {
  selectNextMissionAction,
  canReviseFinalVerification,
  getReadyMissionStepIds,
  calculateMissionProgress,
  planMissionAgents,
} from "../../../packages/core/src/index.js";
import {
  reserveReadyMissionSteps,
  transitionMissionStep,
} from "./mission-step-store.js";
import {
  executeMissionStepWithAI,
  type MissionStepAIExecutionDatabase,
} from "./mission-step-ai-executor.js";

export interface MissionAdvanceEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase
    & MissionDatabase
    & MissionStepAIExecutionDatabase
    & ProviderConnectionDatabase;
  AI_PROVIDER_ENCRYPTION_KEY?: string;
  AI_HUB_API_URL?: string;
  AI_HUB_SERVICE_TOKEN?: string;
  MISSION_QUEUE?: { send(message: { jobId: string }): Promise<void> };
}

const ROUTE_PATTERN =
  /^\/api\/v1\/missions\/([^/]+)\/advance$/;

const MAX_STEPS_PER_ADVANCE = 5;

function getFinalVerificationStepId(
  steps: Array<{ id: string; requiredPermissions: readonly string[] }>
): string | undefined {
  const safeSteps = steps.filter((step) =>
    !step.requiredPermissions.some((permission) =>
      permission === "modify" || permission === "sensitive"
    )
  );
  return safeSteps[safeSteps.length - 1]?.id;
}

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

  // A retry is an explicit user action, not an automatic retry of any failed work.
  let retryStepId: string | undefined;
  try {
    const raw = await request.text();
    if (raw.trim()) {
      const body = JSON.parse(raw);
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => key !== "retryStepId") ||
          (body.retryStepId !== undefined && (typeof body.retryStepId !== "string" ||
            !body.retryStepId.trim() || body.retryStepId.length > 128 || body.retryStepId.includes("/")))) {
        return jsonError("INVALID_RETRY_REQUEST", "Identifiant d’étape à relancer invalide.", 400);
      }
      retryStepId = body.retryStepId;
    }
  } catch {
    return jsonError("INVALID_RETRY_REQUEST", "Demande de reprise invalide.", 400);
  }

  const identity = await authenticateRequest(request, env);

  if (!identity) {
    return jsonError(
      "UNAUTHORIZED",
      "Authentification requise.",
      401
    );
  }

  if (env.MISSION_QUEUE) {
    try {
      const current = await env.DB.prepare("SELECT id FROM ai_mission_jobs WHERE user_id = ? AND mission_id = ? AND status IN ('queued','running')")
        .bind(identity.userId, missionId).all<{id:string}>();
      if (current.results?.length) return jsonError("BACKGROUND_ACTIVE", "Une mission est déjà en cours en arrière-plan.", 409);
    } catch { return jsonError("MISSION_JOB_UNAVAILABLE", "Suivi de mission indisponible.", 503); }
  }
  return runMissionAdvance(env, identity, missionId, retryStepId);
}

/** Internal entry point for authenticated HTTP requests and trusted queue jobs. */
export async function runMissionAdvance(
  env: MissionAdvanceEnvironment,
  identity: AuthenticatedIdentity,
  missionId: string,
  retryStepId?: string,
  options: { background?: boolean } = {}
): Promise<Response> {
  // A queue delivery executes one durable step. This avoids bursts of free-tier
  // AI calls and gives the next delivery a fresh execution budget.
  const executionLimit = options.background ? 1 : MAX_STEPS_PER_ADVANCE;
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

    if (retryStepId) {
      const retryStep = mission.steps.find(candidate => candidate.id === retryStepId);
      if (!retryStep) return jsonError("NOT_FOUND", "Étape introuvable.", 404);
      if (!["failed", "running", "planned"].includes(mission.status) ||
          retryStep.status !== "failed" ||
          mission.steps.some(candidate => candidate.status === "running") ||
          retryStep.requiredPermissions.some(permission => permission === "modify" || permission === "sensitive") ||
          !retryStep.dependsOn.every(id => mission!.steps.some(candidate => candidate.id === id && candidate.status === "completed"))) {
        return jsonError("STEP_NOT_READY", "Seule une étape en échec, non sensible, avec toutes ses dépendances terminées peut être relancée.", 409);
      }
      if (typeof retryStep.retryNotBeforeMs === "number" && retryStep.retryNotBeforeMs > Date.now()) {
        return jsonError("RETRY_COOLDOWN", "Reprise possible après " + new Date(retryStep.retryNotBeforeMs).toISOString() + " (UTC).", 409);
      }
    }

    // Le planificateur doit aussi affecter un agent à une étape
    // relançable après une panne temporaire du fournisseur.
    const originalMission = mission;
    const planningMission = {
      ...mission,
      steps: mission.steps.map((step) =>
        step.status === "failed" &&
        (step.id === retryStepId || /(?:provider temporarily unavailable|HTTP\s*(?:429|502|503|504))/i.test(step.error ?? "") || canReviseFinalVerification(originalMission, step))
          ? { ...step, status: "ready" as const }
          : step
      ),
    };
    const agentPlan = planMissionAgents(
      planningMission,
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
      status: "completed" | "failed" | "needs_input";
      result?: unknown;
      error?: string;
      questions?: string[];
    }> = [];

    let lastExecution:
      Awaited<ReturnType<typeof executeMissionStepWithAI>>
      | null = null;

    let stopOutcome: string | null = null;
    let stopAction: unknown = null;

    const research=createAIHubResearch(env,(query,options)=>searchWithTavily(env.DB,identity.userId,env,query,options));
    let provider:
      import("./providers/types.js").AIProvider | null = null;

    let fallbackProvider:
      import("./providers/types.js").AIProvider | null = null;

    for (
      let index = 0;
      index < executionLimit;
      index += 1
    ) {
      if (processedSteps.length >= executionLimit) {
        break;
      }
      if (!mission) {
        return jsonError("NOT_FOUND", "Mission introuvable pendant l'orchestration.", 404);
      }
      const currentMission = mission;
      const readyIds = getReadyMissionStepIds(currentMission);
      const safeReadyIds = readyIds.filter((stepId) => {
        const readyStep = currentMission.steps.find((item) => item.id === stepId);
        return readyStep && !readyStep.requiredPermissions.some(
          (permission) => permission === "modify" || permission === "sensitive"
        );
      });
      const remainingCapacity = executionLimit - processedSteps.length;
      const batchIds = retryStepId ? [] : safeReadyIds.slice(0, Math.max(0, Math.min(
        remainingCapacity,
        executionLimit - currentMission.steps.filter((step) => step.status === "running").length
      )));

      if (batchIds.length > 1) {
        const assignments = new Map(
          (agentPlan.assignments ?? []).map((item) => [item.stepId, item.agentId])
        );
        if (!provider) {
          provider = new AIHubProvider(env, identity.userId);
          fallbackProvider = null;
        }

        const reservation = await reserveReadyMissionSteps(env.DB, {
          missionId,
          stepIds: batchIds,
          userId: identity.userId,
        });
        if (reservation.status !== "reserved") {
          stopOutcome = "in_progress";
          stopAction = { action: "in_progress", reason: "Les étapes prêtes ont changé d'état ou la capacité concurrente est atteinte." };
          break;
        }

        const executions = await Promise.allSettled(batchIds.map(async (stepId) => {
          const agentId = assignments.get(stepId);
          if (!agentId) throw new Error("Aucun agent autorisé n'est affecté à cette étape.");
          return executeMissionStepWithAI(env.DB, {
            missionId,
            stepId,
            userId: identity.userId,
            permissions: context.permissions,
            agentId,
            preparationOnly: true,
            verifyResult: stepId === getFinalVerificationStepId(currentMission.steps),
            reserved: true,
            searchWeb: research.search,
            enrichWebSources: research.enrich,
            loadDocumentaryReferences: research.references,
            loadAIHubServiceContext: (message) => buildAIHubServiceContext(message, env),
          }, provider!, fallbackProvider);
        }));

        for (let batchIndex = 0; batchIndex < executions.length; batchIndex += 1) {
          const settled = executions[batchIndex];
          const stepId = batchIds[batchIndex];
          if (settled.status === "fulfilled" &&
              (settled.value.status === "completed" ||
               settled.value.status === "failed" ||
               settled.value.status === "needs_input")) {
            processedStepIds.push(stepId);
            if (settled.value.status === "completed") {
              processedSteps.push({ stepId, status: "completed", result: settled.value.result });
            } else if (settled.value.status === "failed") {
              processedSteps.push({ stepId, status: "failed", error: settled.value.error });
            } else {
              processedSteps.push({ stepId, status: "needs_input", questions: settled.value.questions });
            }
            continue;
          }

          const errorMessage = settled.status === "rejected"
            ? "L'exécution concurrente a échoué de manière inattendue."
            : settled.value.status === "not_ready"
              ? settled.value.reason
              : "L'étape réservée est devenue introuvable.";
          const failureTransition = await transitionMissionStep(env.DB, {
            missionId,
            stepId,
            userId: identity.userId,
            transition: "fail",
            error: errorMessage,
          });
          if (failureTransition.status !== "updated") {
            return jsonError(
              "MISSION_STEP_PERSISTENCE_FAILED",
              "Impossible d'enregistrer l'échec d'une étape réservée.",
              503
            );
          }
          processedStepIds.push(stepId);
          processedSteps.push({ stepId, status: "failed", error: errorMessage });
        }

        mission = await getMission(env.DB, identity.userId, missionId);
        if (!mission) {
          return jsonError("NOT_FOUND", "Mission introuvable après exécution parallèle.", 404);
        }
        if (processedSteps.slice(-batchIds.length).some((step) => step.status === "failed")) {
          stopOutcome = "step_failed";
          break;
        }
        if (processedSteps.slice(-batchIds.length).some((step) => step.status === "needs_input")) {
          stopOutcome = "awaiting_input";
          break;
        }
        continue;
      }

      let decision = retryStepId ? { action: "retry_revision" as const, stepId: retryStepId } : selectNextMissionAction(mission);
      if (batchIds.length === 1) {
        decision = { action: "execute", stepId: batchIds[0] };
      }

      const isTransientRetry = decision.action === "retry_transient" || decision.action === "retry_revision";
      if (decision.action !== "execute" && decision.action !== "retry_transient" && decision.action !== "retry_revision") {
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
        provider = new AIHubProvider(env, identity.userId);
        fallbackProvider = null;
      }

      const execution = await executeMissionStepWithAI(
        env.DB,
        {
          missionId,
          stepId: step.id,
          userId: identity.userId,
          permissions: context.permissions,
          agentId: assignment.agentId,
          retry: isTransientRetry,
          preparationOnly: !isTransientRetry,
          verifyResult: step.id === getFinalVerificationStepId(mission.steps),
          searchWeb: research.search,
            enrichWebSources: research.enrich,
            loadDocumentaryReferences: research.references,
          loadAIHubServiceContext: (message) => buildAIHubServiceContext(message, env),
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
      } else if (execution.status === "needs_input") {
        processedSteps.push({
          stepId: execution.stepId,
          status: "needs_input",
          questions: execution.questions,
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
      if (execution.status === "needs_input") {
        stopOutcome = "awaiting_input";
        break;
      }
      if (retryStepId) break; // Exactly one explicit retry; never replay another step.
    }

    const nextAction = selectNextMissionAction(mission);

    if (processedSteps.length === 0) {
      return Response.json({
        status: "success",
        outcome: stopOutcome ?? nextAction.action,
        missionId,
        collaborationMode: agentPlan.mode,
        nextAction: stopAction ?? nextAction,
        progress: calculateMissionProgress(mission),
      });
    }

    let outcome: string;

    if (lastExecution?.status === "failed" ||
        processedSteps.some((step) => step.status === "failed")) {
      outcome = "step_failed";
    } else if (processedSteps.some((step) => step.status === "needs_input")) {
      outcome = "awaiting_input";
    } else if (nextAction.action === "completed") {
      outcome = "mission_completed";
    } else if (
      processedSteps.length >= executionLimit &&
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
      collaborationMode: agentPlan.mode,
      processedSteps,
      processedStepIds,
      mission,
      nextAction: stopAction ?? nextAction,
      progress: calculateMissionProgress(mission),
      executionLimit: retryStepId ? 1 : executionLimit,
    });
  } catch (error) {
    console.error("[MISSIONS] advance failed", {
      missionId,
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonError(
      "MISSION_ADVANCE_FAILED",
      "Impossible de faire avancer cette mission.",
      500
    );
  }
}

