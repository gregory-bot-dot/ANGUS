
import type { PermissionLevel } from "../../contracts/src/index.js";
import {
  createDefaultSkillRegistry,
  type SkillManifest,
} from "../../skills/src/index.js";
import { ToolRegistry } from "../../tools/src/registry.js";
import { validateSkillToolAccess } from "./tool-access.js";

const skillRegistry = createDefaultSkillRegistry();
const toolRegistry = new ToolRegistry();

function filterAuthorizedSkills(
  skills: SkillManifest[],
  permissions: readonly PermissionLevel[],
  tools: ToolRegistry
): SkillManifest[] {
  return skills.filter((skill) =>
    validateSkillToolAccess(
      skill,
      tools,
      permissions
    ).authorized
  );
}

export function getAvailableSkills(
  permissions: readonly PermissionLevel[],
  tools: ToolRegistry = toolRegistry
): SkillManifest[] {
  return filterAuthorizedSkills(
    skillRegistry.availableForPermissions(permissions),
    permissions,
    tools
  );
}

export function getSkillsForMessage(
  message: string,
  permissions: readonly PermissionLevel[],
  tools: ToolRegistry = toolRegistry
): SkillManifest[] {
  return filterAuthorizedSkills(
    skillRegistry.selectForMessage(message, permissions),
    permissions,
    tools
  );
}
