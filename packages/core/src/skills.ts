
import type { PermissionLevel } from "../../contracts/src/index.js";
import {
  createDefaultSkillRegistry,
  type SkillManifest,
} from "../../skills/src/index.js";
import { createDefaultToolRegistry } from "../../tools/src/catalog.js";
import type { ToolManifest } from "../../tools/src/manifest.js";
import { validateSkillToolAccess } from "./tool-access.js";

const skillRegistry = createDefaultSkillRegistry();
const toolRegistry = createDefaultToolRegistry();

export function filterSkillsByToolAccess(
  skills: SkillManifest[],
  permissions: readonly PermissionLevel[],
  tools = toolRegistry
): SkillManifest[] {
  return skills.filter((skill) =>
    validateSkillToolAccess(skill, tools, permissions).authorized
  );
}

export function getAvailableSkills(
  permissions: readonly PermissionLevel[],
  tools = toolRegistry
): SkillManifest[] {
  return filterSkillsByToolAccess(
    skillRegistry.availableForPermissions(permissions),
    permissions,
    tools
  );
}

export function getSkillsForMessage(
  message: string,
  permissions: readonly PermissionLevel[],
  tools = toolRegistry
): SkillManifest[] {
  return filterSkillsByToolAccess(
    skillRegistry.selectForMessage(message, permissions),
    permissions,
    tools
  );
}

export function getAvailableTools(
  permissions: readonly PermissionLevel[]
): ToolManifest[] {
  return toolRegistry.availableForPermissions(permissions);
}

export function getToolsForSkills(
  skills: readonly SkillManifest[],
  permissions: readonly PermissionLevel[]
): ToolManifest[] {
  const selectedIds = new Set(
    skills.flatMap((skill) => skill.tools)
  );

  return toolRegistry.list().filter(
    (tool) =>
      selectedIds.has(tool.id) &&
      toolRegistry.isAuthorized(tool.id, permissions)
  );
}

export function getCoreSkillRegistry() {
  return skillRegistry;
}

export function getCoreToolRegistry() {
  return toolRegistry;
}
