
import type {
  AuthenticatedContext,
  PermissionLevel,
} from "../../contracts/src/index.js";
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
 * Toute modification ou action sensible exige
 * une confirmation explicite.
 */
export function canPerformAction(
  grantedPermissions: readonly PermissionLevel[],
  requiredPermission: PermissionLevel,
  confirmed = false
): boolean {
  if (!hasPermission(grantedPermissions, requiredPermission)) {
    return false;
  }

  if (
    requiredPermission === "modify" ||
    requiredPermission === "sensitive"
  ) {
    return confirmed;
  }

  return true;
}

/**
 * Vérifie intégralement un contexte authentifié.
 */
export function isAuthenticatedContext(
  value: unknown
): value is AuthenticatedContext {
  if (
    typeof value !== "object" ||
    value === null ||
    !("identity" in value) ||
    !("permissions" in value)
  ) {
    return false;
  }

  const context = value as Record<string, unknown>;
  const identity = context.identity;

  if (
    typeof identity !== "object" ||
    identity === null ||
    !("userId" in identity) ||
    !("issuer" in identity) ||
    !("authenticatedAt" in identity)
  ) {
    return false;
  }

  const authenticatedIdentity = identity as Record<string, unknown>;

  return (
    typeof authenticatedIdentity.userId === "string" &&
    authenticatedIdentity.userId.trim().length > 0 &&
    typeof authenticatedIdentity.issuer === "string" &&
    authenticatedIdentity.issuer.trim().length > 0 &&
    typeof authenticatedIdentity.authenticatedAt === "string" &&
    authenticatedIdentity.authenticatedAt.trim().length > 0 &&
    isPermissionList(context.permissions)
  );
}
export { verifyFirebaseIdToken } from "./firebase-token.js";