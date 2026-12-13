
import type {
  AuthenticatedContext,
  Mission,
  MissionStep,
  PermissionLevel,
} from "../../contracts/src/index.js";
import { isAuthenticatedContext } from "../../security/src/index.js";
import type { SkillRegistry } from "../../skills/src/registry.js";
import type { ToolRegistry } from "../../tools/src/registry.js";

export interface MissionPlanStepInput {
  id: string;
  title: string;
  description: string;
  skillIds: string[];
  toolIds: string[];
  dependsOn: string[];
}

export interface MissionPlanInput {
  id: string;
  title: string;
  objective: string;
  createdAt: string;
  steps: MissionPlanStepInput[];
}

export function createMissionPlan(
  input: MissionPlanInput,
  context: AuthenticatedContext,
  skills: SkillRegistry,
  tools: ToolRegistry
): Mission {
  if (!isAuthenticatedContext(context)) {
    throw new Error("Contexte authentifié invalide.");
  }

  if (
    !input.id?.trim() ||
    !input.title?.trim() ||
    !input.objective?.trim() ||
    !Number.isFinite(Date.parse(input.createdAt))
  ) {
    throw new Error("Informations de mission invalides.");
  }

  if (!Array.isArray(input.steps) || input.steps.length === 0) {
    throw new Error("Une mission doit contenir au moins une étape.");
  }

  const stepIds = input.steps.map((step) => step.id);

  if (
    stepIds.some((id) => !id?.trim()) ||
    new Set(stepIds).size !== stepIds.length
  ) {
    throw new Error("Identifiants d'étapes invalides ou dupliqués.");
  }

  const knownStepIds = new Set(stepIds);

  for (const step of input.steps) {
    if (
      !step.title?.trim() ||
      !step.description?.trim() ||
      !Array.isArray(step.skillIds) ||
      !Array.isArray(step.toolIds) ||
      !Array.isArray(step.dependsOn)
    ) {
      throw new Error(`Étape invalide : ${step.id}.`);
    }

    if (
      new Set(step.skillIds).size !== step.skillIds.length ||
      new Set(step.toolIds).size !== step.toolIds.length ||
      new Set(step.dependsOn).size !== step.dependsOn.length
    ) {
      throw new Error(`Éléments dupliqués dans l'étape : ${step.id}.`);
    }

    for (const dependency of step.dependsOn) {
      if (
        !knownStepIds.has(dependency) ||
        dependency === step.id
      ) {
        throw new Error(
          `Dépendance invalide dans l'étape : ${step.id}.`
        );
      }
    }
  }

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const stepsById = new Map(
    input.steps.map((step) => [step.id, step])
  );

  const visit = (id: string): void => {
    if (visiting.has(id)) {
      throw new Error("Cycle détecté dans les dépendances.");
    }

    if (visited.has(id)) {
      return;
    }

    visiting.add(id);

    const step = stepsById.get(id);

    for (const dependency of step?.dependsOn ?? []) {
      visit(dependency);
    }

    visiting.delete(id);
    visited.add(id);
  };

  for (const id of stepIds) {
    visit(id);
  }

  const granted = context.permissions;
  let approvalRequired = false;

  const missionSteps: MissionStep[] = input.steps.map((step) => {
    const requiredPermissions = new Set<PermissionLevel>();
    const declaredToolIds = new Set<string>();
    const approvalToolIds = new Set<string>();

    for (const skillId of step.skillIds) {
      const skill = skills.get(skillId);

      if (!skill) {
        throw new Error(`Compétence inconnue : ${skillId}.`);
      }

      for (const permission of skill.permissions) {
        requiredPermissions.add(permission);
      }

      for (const toolId of skill.tools) {
        declaredToolIds.add(toolId);
      }
    }

    for (const toolId of step.toolIds) {
      if (!declaredToolIds.has(toolId)) {
        throw new Error(
          `Outil non déclaré par les compétences : ${toolId}.`
        );
      }

      const tool = tools.get(toolId);

      if (!tool) {
        throw new Error(`Outil inconnu : ${toolId}.`);
      }

      for (const permission of tool.requiredPermissions) {
        requiredPermissions.add(permission);

        if (
          permission === "modify" ||
          permission === "sensitive"
        ) {
          approvalToolIds.add(toolId);
        }
      }
    }

    const permissions = [...requiredPermissions];

    for (const permission of permissions) {
      if (!granted.includes(permission)) {
        throw new Error(
          `Permission insuffisante : ${permission}.`
        );
      }
    }

    if (
      permissions.includes("modify") ||
      permissions.includes("sensitive")
    ) {
      approvalRequired = true;
    }

    const requiresApproval = approvalToolIds.size > 0 ||
      permissions.includes("modify") ||
      permissions.includes("sensitive");

    return {
      id: step.id,
      missionId: input.id,
      title: step.title.trim(),
      description: step.description.trim(),
      status: requiresApproval
        ? "awaiting_approval"
        : step.dependsOn.length > 0
          ? "pending"
          : "ready",
      skillIds: [...step.skillIds],
      toolIds: [...step.toolIds],
      requiredPermissions: permissions,
      dependsOn: [...step.dependsOn],
    };
  });

  const createdAt = new Date(input.createdAt).toISOString();

  return {
    id: input.id,
    userId: context.identity.userId,
    title: input.title.trim(),
    objective: input.objective.trim(),
    status: approvalRequired ? "awaiting_approval" : "planned",
    steps: missionSteps,
    createdAt,
    updatedAt: createdAt,
  };
}
