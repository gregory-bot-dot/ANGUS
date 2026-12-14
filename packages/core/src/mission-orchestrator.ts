
import type {
  Mission,
  MissionStep,
} from "../../contracts/src/index.js";

export type MissionOrchestrationDecision =
  | { action: "execute"; stepId: string }
  | { action: "approval_required"; stepId: string }
  | { action: "retry_requires_approval"; stepId: string }
  | { action: "in_progress"; stepId: string }
  | { action: "waiting_dependencies"; stepIds: string[] }
  | { action: "paused" }
  | { action: "completed" }
  | { action: "failed"; stepId?: string }
  | { action: "cancelled" }
  | { action: "not_started" }
  | { action: "blocked"; reason: string };

function dependenciesCompleted(
  step: MissionStep,
  steps: MissionStep[]
): boolean {
  return step.dependsOn.every((dependencyId) =>
    steps.some(
      (dependency) =>
        dependency.id === dependencyId &&
        dependency.status === "completed"
    )
  );
}

export function selectNextMissionAction(
  mission: Mission
): MissionOrchestrationDecision {
  if (
    !mission ||
    !Array.isArray(mission.steps) ||
    !mission.steps.every(
      (step) =>
        step &&
        typeof step.id === "string" &&
        typeof step.missionId === "string" &&
        Array.isArray(step.dependsOn)
    )
  ) {
    return {
      action: "blocked",
      reason: "La structure de la mission est invalide.",
    };
  }

  if (mission.status === "cancelled") {
    return { action: "cancelled" };
  }

  if (mission.status === "completed") {
    return { action: "completed" };
  }

  if (mission.status === "paused") {
    return { action: "paused" };
  }

  if (mission.status === "draft") {
    return { action: "not_started" };
  }

  if (mission.status === "awaiting_approval") {
    const step = mission.steps.find(
      (item) => item.status === "awaiting_approval"
    );

    return step
      ? { action: "approval_required", stepId: step.id }
      : {
          action: "blocked",
          reason: "Approbation attendue sans étape correspondante.",
        };
  }

  const runningStep = mission.steps.find(
    (step) => step.status === "running"
  );

  if (runningStep) {
    return {
      action: "in_progress",
      stepId: runningStep.id,
    };
  }

  if (mission.status === "failed") {
    const failedStep = mission.steps.find(
      (step) => step.status === "failed"
    );

    return failedStep
      ? {
          action: "retry_requires_approval",
          stepId: failedStep.id,
        }
      : { action: "failed" };
  }

  const readyStep = mission.steps.find(
    (step) =>
      step.status === "ready" &&
      dependenciesCompleted(step, mission.steps)
  );

  if (readyStep) {
    return { action: "execute", stepId: readyStep.id };
  }

  const approvalStep = mission.steps.find(
    (step) => step.status === "awaiting_approval"
  );

  if (approvalStep) {
    return {
      action: "approval_required",
      stepId: approvalStep.id,
    };
  }

  const failedStep = mission.steps.find(
    (step) => step.status === "failed"
  );

  if (failedStep) {
    return {
      action: "retry_requires_approval",
      stepId: failedStep.id,
    };
  }

  const pendingSteps = mission.steps.filter(
    (step) => step.status === "pending"
  );

  if (pendingSteps.length > 0) {
    const unresolved = pendingSteps.filter(
      (step) => !dependenciesCompleted(step, mission.steps)
    );

    if (unresolved.length === 0) {
      return {
        action: "blocked",
        reason: "Une étape en attente possède des dépendances terminées mais n'a pas été débloquée.",
      };
    }

    return {
      action: "waiting_dependencies",
      stepIds: unresolved.map((step) => step.id),
    };
  }

  if (
    mission.steps.length > 0 &&
    mission.steps.every(
      (step) =>
        step.status === "completed" ||
        step.status === "skipped"
    )
  ) {
    return { action: "completed" };
  }

  return {
    action: "blocked",
    reason: "Aucune étape ne peut être sélectionnée dans l'état actuel.",
  };
}
