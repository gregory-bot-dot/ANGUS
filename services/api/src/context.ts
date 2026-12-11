
import type {
  AuthenticatedContext,
  AuthenticatedIdentity,
} from "../../../packages/contracts/src/index.js";
import {
  loadUserPermissions,
  type PermissionsDatabase,
} from "./permissions.js";

/**
 * Construit le contexte transmis au CORE.
 * L'identité doit avoir été vérifiée par Firebase côté serveur.
 */
export async function buildAuthenticatedContext(
  identity: AuthenticatedIdentity,
  database: PermissionsDatabase
): Promise<AuthenticatedContext> {
  if (
    !identity ||
    typeof identity.userId !== "string" ||
    !identity.userId.trim() ||
    typeof identity.issuer !== "string" ||
    !identity.issuer.trim() ||
    typeof identity.authenticatedAt !== "string" ||
    !identity.authenticatedAt.trim()
  ) {
    throw new Error("Identité authentifiée invalide.");
  }

  const permissions = await loadUserPermissions(
    database,
    identity.userId
  );

  return {
    identity,
    permissions,
  };
}
