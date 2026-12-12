
import type { PermissionLevel } from "../../contracts/src/index.js";
import {
  createDefaultSkillRegistry,
  type SkillManifest,
} from "../../skills/src/index.js";

const skillRegistry = createDefaultSkillRegistry();

export function getAvailableSkills(
  permissions: readonly PermissionLevel[]
): SkillManifest[] {
  return skillRegistry.availableForPermissions(permissions);
}
