
import type { PermissionLevel } from "../../../packages/contracts/src/index.js";
import { parseActivePermissions } from "../../../packages/security/src/permissions.js";

interface PermissionRow {
  permission: unknown;
  revoked_at: unknown;
}

interface D1QueryResult<T> {
  results?: T[];
}

interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  all<T>(): Promise<D1QueryResult<T>>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface PermissionsDatabase {
  prepare(query: string): D1Statement;
}

/**
 * Charge les permissions actives d'un utilisateur.
 * L'identité doit provenir de l'authentification serveur.
 */
export async function loadUserPermissions(
  database: PermissionsDatabase,
  userId: string
): Promise<PermissionLevel[]> {
  if (
    typeof userId !== "string" ||
    !userId.trim()
  ) {
    throw new Error("Identifiant utilisateur invalide.");
  }

  const result = await database
    .prepare(
      `SELECT permission, revoked_at
       FROM user_permissions
       WHERE user_id = ?
       AND revoked_at IS NULL`
    )
    .bind(userId)
    .all<PermissionRow>();

  if (!Array.isArray(result.results)) {
    throw new Error("Résultat D1 invalide.");
  }

  return parseActivePermissions(result.results);
}
