
import type { PermissionLevel } from "../../contracts/src/index.js";

/**
 * Vérifie qu'une permission précise a été accordée.
 * Les permissions ne s'héritent pas les unes des autres.
 */
export function hasPermission(
  grantedPermissions: readonly PermissionLevel[],
  requiredPermission: PermissionLevel
): boolean {
  return grantedPermissions.includes(requiredPermission);
}

/**
 * Vérifie si une action peut être exécutée.
 * Une action sensible exige toujours une confirmation explicite.
 */
export function canPerformAction(
  grantedPermissions: readonly PermissionLevel[],
  requiredPermission: PermissionLevel,
  confirmed = false
): boolean {
  if (!hasPermission(grantedPermissions, requiredPermission)) {
    return false;
  }

  if (requiredPermission === "sensitive") {
    return confirmed;
  }

  return true;
}
