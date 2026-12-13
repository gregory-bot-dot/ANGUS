
import type { PermissionLevel } from "../../contracts/src/index.js";

export interface ToolManifest {
  id: string;
  name: string;
  description: string;
  requiredPermissions: PermissionLevel[];
}

export interface ToolValidationResult {
  valid: boolean;
  errors: string[];
}

const TOOL_ID_PATTERN =
  /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;

const ALLOWED_PERMISSIONS: PermissionLevel[] = [
  "read",
  "prepare",
  "modify",
  "sensitive",
];

export function validateToolManifest(
  value: unknown
): ToolValidationResult {
  const errors: string[] = [];

  if (!value || typeof value !== "object") {
    return {
      valid: false,
      errors: ["Définition d'outil invalide."],
    };
  }

  const tool = value as Record<string, unknown>;

  if (
    typeof tool.id !== "string" ||
    !TOOL_ID_PATTERN.test(tool.id)
  ) {
    errors.push("Identifiant d'outil invalide.");
  }

  if (
    typeof tool.name !== "string" ||
    !tool.name.trim()
  ) {
    errors.push("Nom de l'outil obligatoire.");
  }

  if (
    typeof tool.description !== "string" ||
    !tool.description.trim()
  ) {
    errors.push("Description de l'outil obligatoire.");
  }

  if (
    !Array.isArray(tool.requiredPermissions) ||
    tool.requiredPermissions.length === 0 ||
    !tool.requiredPermissions.every(
      (permission) =>
        ALLOWED_PERMISSIONS.includes(
          permission as PermissionLevel
        )
    ) ||
    new Set(tool.requiredPermissions).size !==
      tool.requiredPermissions.length
  ) {
    errors.push("Permissions de l'outil invalides.");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
