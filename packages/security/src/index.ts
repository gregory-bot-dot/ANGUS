
import type { PermissionLevel } from "../../contracts/src/index.js";

const PERMISSION_LEVELS = [
  "read",
  "prepare",
  "modify",
  "sensitive",
] as const;

/**
 * Vérifie qu'une valeur correspond à une permission autorisée.
 */
export function isPermissionLevel(
  value: unknown
): value is PermissionLevel {
  return (
    typeof value === "string" &&
    (PERMISSION_LEVELS as readonly string[]).includes(value)
  );
}

/**
 * Vérifie qu'une liste ne contient que des permissions autorisées.
 */
export function isPermissionList(
  value: unknown
): value is PermissionLevel[] {
  return (
    Array.isArray(value) &&
    value.every(isPermissionLevel)
  );
}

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
