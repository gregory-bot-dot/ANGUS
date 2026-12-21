
import type { PermissionLevel } from "../../contracts/src/index.js";

export type AgentRole =
  | "orchestrator"
  | "planner"
  | "researcher"
  | "developer"
  | "verifier";

export interface AgentManifest {
  id: string;
  name: string;
  description: string;
  version: string;
  role: AgentRole;
  instructions: string;
  skills: string[];
  tools: string[];
  permissions: PermissionLevel[];
  tags: string[];
}

export interface AgentValidationResult {
  valid: boolean;
  errors: string[];
}

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

const SKILL_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TOOL_ID_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;

const ALLOWED_ROLES: AgentRole[] = [
  "orchestrator",
  "planner",
  "researcher",
  "developer",
  "verifier",
];

const ALLOWED_PERMISSIONS: PermissionLevel[] = [
  "read",
  "prepare",
  "modify",
  "sensitive",
];

function isUniqueStringArray(
  value: unknown,
  pattern?: RegExp
): value is string[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === "string" &&
        item.trim().length > 0 &&
        (!pattern || pattern.test(item))
    ) &&
    new Set(value).size === value.length
  );
}

export function validateAgentManifest(
  value: unknown
): AgentValidationResult {
  const errors: string[] = [];

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return {
      valid: false,
      errors: ["Manifeste d'agent invalide."],
    };
  }

  const agent = value as Record<string, unknown>;

  if (
    typeof agent.id !== "string" ||
    !ID_PATTERN.test(agent.id)
  ) {
    errors.push("Identifiant d'agent invalide.");
  }

  if (
    typeof agent.name !== "string" ||
    !agent.name.trim() ||
    agent.name.length > 100
  ) {
    errors.push("Nom de l'agent invalide.");
  }

  if (
    typeof agent.description !== "string" ||
    !agent.description.trim() ||
    agent.description.length > 1000
  ) {
    errors.push("Description de l'agent invalide.");
  }

  if (
    typeof agent.version !== "string" ||
    !VERSION_PATTERN.test(agent.version)
  ) {
    errors.push("Version de l'agent invalide.");
  }

  if (
    typeof agent.role !== "string" ||
    !ALLOWED_ROLES.includes(agent.role as AgentRole)
  ) {
    errors.push("Rôle de l'agent invalide.");
  }

  if (
    typeof agent.instructions !== "string" ||
    !agent.instructions.trim() ||
    agent.instructions.length > 10000
  ) {
    errors.push("Instructions de l'agent invalides.");
  }

  if (!isUniqueStringArray(agent.skills, SKILL_ID_PATTERN)) {
    errors.push("Liste des compétences invalide.");
  }

  if (!isUniqueStringArray(agent.tools, TOOL_ID_PATTERN)) {
    errors.push("Liste des outils invalide.");
  }

  if (
    !Array.isArray(agent.permissions) ||
    agent.permissions.length === 0 ||
    !agent.permissions.every(
      (permission) =>
        ALLOWED_PERMISSIONS.includes(
          permission as PermissionLevel
        )
    ) ||
    new Set(agent.permissions).size !== agent.permissions.length
  ) {
    errors.push("Permissions de l'agent invalides.");
  }

  if (!isUniqueStringArray(agent.tags)) {
    errors.push("Liste des catégories invalide.");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
