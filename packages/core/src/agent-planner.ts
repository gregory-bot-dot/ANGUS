
import type {
  Mission,
  MissionStep,
  PermissionLevel,
} from "../../contracts/src/index.js";
import {
  getAgentsByRole,
  getAvailableAgents,
} from "./agents.js";

export type AgentCollaborationMode =
  | "sequential"
  | "parallel"
  | "hybrid";

export interface AgentAssignment {
  stepId: string;
  agentId: string;
}

export interface AgentPlan {
  valid: boolean;
  mode?: AgentCollaborationMode;
  assignments?: AgentAssignment[];
  executionLayers?: string[][];
  verifierAgentId?: string;
  approvalRequiredStepIds?: string[];
  errors: string[];
}

function getExecutionLayers(
  steps: MissionStep[]
): string[][] | null {
  const remaining = new Set(steps.map((step) => step.id));
  const completed = new Set<string>();
  const layers: string[][] = [];

  while (remaining.size > 0) {
    const ready = steps
      .filter(
        (step) =>
          remaining.has(step.id) &&
          step.dependsOn.every((id) => completed.has(id))
      )
      .map((step) => step.id);

    if (ready.length === 0) {
      return null;
    }

    layers.push(ready);

    for (const id of ready) {
      remaining.delete(id);
      completed.add(id);
    }
  }

  return layers;
}

function determineMode(
  layers: string[][],
  steps: MissionStep[]
): AgentCollaborationMode {
  const hasParallelLayer = layers.some(
    (layer) => layer.length > 1
  );

  const hasDependencies = steps.some(
    (step) => step.dependsOn.length > 0
  );

  if (!hasParallelLayer) {
    return "sequential";
  }

  return hasDependencies ? "hybrid" : "parallel";
}

function requiresApproval(step: MissionStep): boolean {
  return step.requiredPermissions.some(
    (permission) =>
      permission === "modify" ||
      permission === "sensitive"
  );
}

function canHandleStep(
  agent: ReturnType<typeof getAvailableAgents>[number],
  step: MissionStep
): boolean {
  return (
    step.skillIds.every((id) => agent.skills.includes(id)) &&
    step.toolIds.every((id) => agent.tools.includes(id)) &&
    step.requiredPermissions.every((permission) =>
      agent.permissions.includes(permission)
    )
  );
}

function validateMission(
  mission: Mission
): string[] {
  const errors: string[] = [];

  if (
    !mission ||
    typeof mission.id !== "string" ||
    !mission.id.trim() ||
    !Array.isArray(mission.steps) ||
    mission.steps.length === 0
  ) {
    return ["Mission invalide ou sans étapes."];
  }

  const ids = mission.steps.map((step) => step.id);

  if (
    ids.some((id) => !id?.trim()) ||
    new Set(ids).size !== ids.length
  ) {
    errors.push("Identifiants d'étapes invalides ou dupliqués.");
  }

  const knownIds = new Set(ids);

  for (const step of mission.steps) {
    if (
      step.missionId !== mission.id ||
      !Array.isArray(step.skillIds) ||
      !Array.isArray(step.toolIds) ||
      !Array.isArray(step.requiredPermissions) ||
      !Array.isArray(step.dependsOn)
    ) {
      errors.push(`Structure invalide pour l'étape ${step.id}.`);
      continue;
    }

    if (
      new Set(step.dependsOn).size !== step.dependsOn.length ||
      step.dependsOn.some(
        (id) => !knownIds.has(id) || id === step.id
      )
    ) {
      errors.push(`Dépendances invalides pour ${step.id}.`);
    }
  }

  return errors;
}

export function planMissionAgents(
  mission: Mission,
  permissions: readonly PermissionLevel[]
): AgentPlan {
  const errors = validateMission(mission);

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const layers = getExecutionLayers(mission.steps);

  if (!layers) {
    return {
      valid: false,
      errors: ["Un cycle existe dans les dépendances de la mission."],
    };
  }

  const availableAgents = getAvailableAgents(permissions);

  const verifier = getAgentsByRole(
    "verifier",
    permissions
  )[0];

  if (!verifier) {
    return {
      valid: false,
      errors: ["Aucun agent Verifier disponible avec ces permissions."],
    };
  }

  const assignments: AgentAssignment[] = [];
  const approvalRequiredStepIds: string[] = [];

  for (const step of mission.steps) {
    // Les étapes déjà terminées, annulées, ignorées ou en attente
    // d'approbation ne doivent pas bloquer l'affectation des autres.
    if (
      step.status === "completed" ||
      step.status === "skipped" ||
      step.status === "cancelled" ||
      step.status === "awaiting_approval" ||
      step.status === "failed"
    ) {
      continue;
    }

    // Une étape sensible est mise en attente d'approbation.
    // Elle ne doit pas être rejetée simplement parce que
    // l'utilisateur ne possède pas encore la permission modify.
    if (requiresApproval(step)) {
      approvalRequiredStepIds.push(step.id);
      continue;
    }

    const missingPermissions = step.requiredPermissions.filter(
      (permission) => !permissions.includes(permission)
    );

    if (missingPermissions.length > 0) {
      errors.push(
        `Permissions insuffisantes pour l'étape ${step.id}: ${missingPermissions.join(", ")}.`
      );
      continue;
    }

    const candidates = availableAgents.filter(
      (agent) =>
        !agent.permissions.includes("sensitive") &&
        agent.role !== "orchestrator" &&
        agent.role !== "verifier" &&
        canHandleStep(agent, step)
    ).sort((a, b) => {
      const needsResearch = step.skillIds.includes("recherche");
      const needsOrganisation = step.skillIds.includes("organisation");
      const preferredRole = needsResearch && needsOrganisation
        ? "planner"
        : needsResearch
          ? "researcher"
          : needsOrganisation
            ? "planner"
            : null;
      if (!preferredRole) return 0;
      return Number(b.role === preferredRole) - Number(a.role === preferredRole);
    });

    if (candidates.length === 0) {
      errors.push(
        `Aucun agent autorisé ne peut traiter l'étape ${step.id}.`
      );
      continue;
    }

    assignments.push({
      stepId: step.id,
      agentId: candidates[0].id,
    });
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
    };
  }

  return {
    valid: true,
    mode: determineMode(layers, mission.steps),
    assignments,
    executionLayers: layers,
    verifierAgentId: verifier.id,
    approvalRequiredStepIds,
    errors: [],
  };
}
