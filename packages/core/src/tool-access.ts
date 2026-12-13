
import type { PermissionLevel } from "../../contracts/src/index.js";
import type { SkillManifest } from "../../skills/src/manifest.js";
import type { ToolRegistry } from "../../tools/src/registry.js";

export interface SkillToolAccessResult {
  authorized: boolean;
  toolIds: string[];
  errors: string[];
}

export function validateSkillToolAccess(
  skill: SkillManifest,
  registry: ToolRegistry,
  granted: readonly PermissionLevel[]
): SkillToolAccessResult {
  const errors: string[] = [];

  const skillAuthorized = skill.permissions.every(
    (permission) => granted.includes(permission)
  );

  if (!skillAuthorized) {
    errors.push(
      "Les permissions de la compétence sont insuffisantes."
    );
  }

  for (const toolId of skill.tools) {
    if (!registry.has(toolId)) {
      errors.push(`Outil inconnu : ${toolId}.`);
      continue;
    }

    if (!registry.isAuthorized(toolId, granted)) {
      errors.push(
        `Permission insuffisante pour l'outil : ${toolId}.`
      );
    }
  }

  return {
    authorized: errors.length === 0,
    toolIds: errors.length === 0 ? [...skill.tools] : [],
    errors,
  };
}
