
import type {
  Mission,
  MissionStep,
} from "../../contracts/src/index.js";

export type MissionOrchestrationDecision =
  | { action: "execute"; stepId: string }
  | { action: "approval_required"; stepId: string }
  | { action: "awaiting_input"; stepId: string }
  | { action: "retry_requires_approval"; stepId: string }
  | { action: "retry_transient"; stepId: string }
  | { action: "retry_revision"; stepId: string }
  | { action: "in_progress"; stepId: string }
  | { action: "waiting_dependencies"; stepIds: string[] }
  | { action: "paused" }
  | { action: "completed" }
  | { action: "failed"; stepId?: string }
  | { action: "cancelled" }
  | { action: "not_started" }
  | { action: "blocked"; reason: string };

function isValidMissionStructure(mission: Mission): boolean {
  if (
    !mission ||
    typeof mission.id !== "string" ||
    !mission.id.trim() ||
    !Array.isArray(mission.steps)
  ) {
    return false;
  }

  const validMissionStatuses: Mission["status"][] = [
    "draft",
    "planned",
    "awaiting_approval",
    "awaiting_input",
    "running",
    "paused",
    "completed",
    "failed",
    "cancelled",
  ];

  const validStepStatuses: MissionStep["status"][] = [
    "pending",
    "ready",
    "awaiting_approval",
    "needs_input",
    "running",
    "completed",
    "failed",
    "skipped",
    "cancelled",
  ];

  if (!validMissionStatuses.includes(mission.status)) {
    return false;
  }

  const ids = new Set<string>();

  for (const step of mission.steps) {
    if (
      !step ||
      typeof step.id !== "string" ||
      !step.id.trim() ||
      step.missionId !== mission.id ||
      !validStepStatuses.includes(step.status) ||
      !Array.isArray(step.dependsOn) ||
      ids.has(step.id)
    ) {
      return false;
    }

    ids.add(step.id);
  }

  for (const step of mission.steps) {
    const dependencies = new Set(step.dependsOn);

    if (
      dependencies.size !== step.dependsOn.length ||
      step.dependsOn.some(
        (dependencyId) =>
          typeof dependencyId !== "string" ||
          !ids.has(dependencyId) ||
          dependencyId === step.id
      )
    ) {
      return false;
    }
  }

  const visited = new Set<string>();
  const visiting = new Set<string>();

  function hasCycle(stepId: string): boolean {
    if (visiting.has(stepId)) {
      return true;
    }

    if (visited.has(stepId)) {
      return false;
    }

    visiting.add(stepId);

    const step = mission.steps.find(
      (item) => item.id === stepId
    );

    if (
      step?.dependsOn.some((dependencyId) =>
        hasCycle(dependencyId)
      )
    ) {
      return true;
    }

    visiting.delete(stepId);
    visited.add(stepId);

    return false;
  }

  return !mission.steps.some((step) =>
    hasCycle(step.id)
  );
}

function hasVerifiableStepResult(step: MissionStep): boolean {
  const result = step.result;

  if (result === undefined || result === null) {
    return false;
  }

  if (typeof result === "string") {
    return result.trim().length > 0;
  }

  if (Array.isArray(result)) {
    return result.length > 0;
  }

  if (typeof result === "object") {
    return Object.keys(result).length > 0;
  }

  return true;
}

function isMissionStateConsistent(mission: Mission): boolean {
  const statuses = mission.steps.map((step) => step.status);

  const hasRunning = statuses.includes("running");
  const hasFailed = statuses.includes("failed");
  const hasApproval = statuses.includes("awaiting_approval");
  const hasInputRequest = statuses.includes("needs_input");

  switch (mission.status) {
    case "planned":
      return (
        !hasRunning &&
        !hasFailed &&
        !hasApproval &&
        !statuses.includes("cancelled") &&
        !statuses.includes("skipped") &&
        statuses.some(
          (status) =>
            status === "ready" ||
            status === "pending"
        )
      );

    case "awaiting_approval":
      return hasApproval && !hasRunning && !hasFailed && !hasInputRequest;

    case "awaiting_input":
      return hasInputRequest && !hasRunning && !hasFailed && !hasApproval;

    case "running":
      return (
        !hasApproval &&
        (!hasInputRequest || hasRunning) &&
        (!hasFailed || hasRunning) &&
        statuses.some(
          (status) =>
            status === "running" ||
            status === "ready" ||
            status === "pending"
        )
      );

    case "failed":
      return hasFailed && !hasRunning && !hasApproval;

    case "paused":
      return !hasRunning;

    case "completed":
      return (
        statuses.length > 0 &&
        mission.steps.every(
          (step) =>
            step.status === "skipped" ||
            (
              step.status === "completed" &&
              hasVerifiableStepResult(step)
            )
        )
      );

    default:
      return true;
  }
}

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

/** Reprendre uniquement une vérification finale documentaire, jamais une action sensible. */
export function canReviseFinalVerification(mission: Mission, step: MissionStep): boolean {
  const safe = (candidate: MissionStep) => candidate.requiredPermissions.every(
    permission => permission === "read" || permission === "prepare"
  );
  const finalSafe = mission.steps.filter(safe).at(-1);
  return mission.status === "failed" && step.status === "failed" &&
    finalSafe?.id === step.id && safe(step) &&
    /vérification finale|livraison|dossier final/i.test(step.title) &&
    /^Vérification refusée\s*:/i.test(step.error ?? "") &&
    step.toolIds.every(tool => tool === "web.search") &&
    dependenciesCompleted(step, mission.steps);
}

/**
 * Retourne toutes les étapes prêtes dont les dépendances
 * sont terminées. Plusieurs étapes indépendantes peuvent
 * donc être sélectionnées même si une autre est déjà en cours.
 *
 * Cette fonction prépare la sélection parallèle ; la route
 * d'exécution reste séquentielle tant que le moteur parallèle
 * sécurisé n'est pas activé.
 */
export function getReadyMissionStepIds(
  mission: Mission
): string[] {
  if (
    !isValidMissionStructure(mission) ||
    !isMissionStateConsistent(mission)
  ) {
    return [];
  }

  if (
    mission.status !== "planned" &&
    mission.status !== "running"
  ) {
    return [];
  }

  // Après un échec, aucune nouvelle étape ne démarre ;
  // seules les étapes déjà running sont autorisées à terminer.
  if (mission.steps.some((step) => step.status === "failed")) {
    return [];
  }

  // Une clarification bloque tout nouveau travail, mais laisse les
  // étapes parallèles déjà lancées terminer.
  if (mission.steps.some((step) => step.status === "needs_input")) {
    return [];
  }

  return mission.steps
    .filter(
      (step) =>
        step.status === "ready" &&
        dependenciesCompleted(step, mission.steps)
    )
    .map((step) => step.id);
}

export function selectNextMissionAction(
  mission: Mission
): MissionOrchestrationDecision {
  if (!isValidMissionStructure(mission)) {
    return {
      action: "blocked",
      reason: "La structure de la mission ou ses dépendances sont invalides.",
    };
  }

  if (!isMissionStateConsistent(mission)) {
    return {
      action: "blocked",
      reason: "Le statut général de la mission est incohérent avec celui de ses étapes.",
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

  if (mission.status === "awaiting_input") {
    const step = mission.steps.find((item) => item.status === "needs_input");
    return step
      ? { action: "awaiting_input", stepId: step.id }
      : { action: "blocked", reason: "Précisions attendues sans étape correspondante." };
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

  const inputStep = mission.steps.find((step) => step.status === "needs_input");
  if (inputStep) {
    return { action: "awaiting_input", stepId: inputStep.id };
  }

  if (mission.status === "failed") {
    const failedStep = mission.steps.find(
      (step) => step.status === "failed"
    );

    if (!failedStep) return { action: "failed" };
    if (canReviseFinalVerification(mission, failedStep)) return { action: "retry_revision", stepId: failedStep.id };
    return /(?:provider temporarily unavailable|HTTP\s*(?:429|502|503|504))/i.test(
      failedStep.error ?? ""
    )
      ? { action: "retry_transient", stepId: failedStep.id }
      : { action: "retry_requires_approval", stepId: failedStep.id };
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
