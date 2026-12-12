
import type { PermissionLevel } from "../../contracts/src/index.js";

export interface SkillManifest {
  id: string;
  name: string;
  description: string;
  version: string;
  instructions: string;
  tools: string[];
  permissions: PermissionLevel[];
  tags: string[];
  aliases?: string[];
}

export interface SkillValidationResult {
  valid: boolean;
  errors: string[];
}

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
const TOOL_ID_PATTERN =
  /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;

const ALLOWED_PERMISSIONS: PermissionLevel[] = [
  "read",
  "prepare",
  "modify",
  "sensitive",
];

export function validateSkillManifest(
  value: unknown
): SkillValidationResult {
  const errors: string[] = [];

  if (!value || typeof value !== "object") {
    return {
      valid: false,
      errors: ["Manifest invalide."],
    };
  }

  const manifest = value as Record<string, unknown>;

  if (
    typeof manifest.id !== "string" ||
    !ID_PATTERN.test(manifest.id)
  ) {
    errors.push("Identifiant de compétence invalide.");
  }

  if (
    typeof manifest.name !== "string" ||
    !manifest.name.trim()
  ) {
    errors.push("Nom obligatoire.");
  }

  if (
    typeof manifest.description !== "string" ||
    !manifest.description.trim()
  ) {
    errors.push("Description obligatoire.");
  }

  if (
    typeof manifest.version !== "string" ||
    !VERSION_PATTERN.test(manifest.version)
  ) {
    errors.push("Version invalide.");
  }

  if (
    typeof manifest.instructions !== "string" ||
    !manifest.instructions.trim()
  ) {
    errors.push("Instructions obligatoires.");
  }

  if (
    !Array.isArray(manifest.tools) ||
    !manifest.tools.every(
      (tool) =>
        typeof tool === "string" &&
        TOOL_ID_PATTERN.test(tool)
    ) ||
    new Set(manifest.tools).size !== manifest.tools.length
  ) {
    errors.push("Liste des outils invalide.");
  }

  if (
    !Array.isArray(manifest.permissions) ||
    manifest.permissions.length === 0 ||
    !manifest.permissions.every(
      (permission) =>
        ALLOWED_PERMISSIONS.includes(
          permission as PermissionLevel
        )
    )
  ) {
    errors.push("Permissions invalides.");
  }

  if (
    !Array.isArray(manifest.tags) ||
    !manifest.tags.every(
      (tag) => typeof tag === "string"
    )
  ) {
    errors.push("Liste des catégories invalide.");
  }

  if (
    manifest.aliases !== undefined &&
    (!Array.isArray(manifest.aliases) ||
      !manifest.aliases.every(
        (alias) =>
          typeof alias === "string" &&
          alias.trim().length > 0
      ))
  ) {
    errors.push("Liste des synonymes invalide.");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
