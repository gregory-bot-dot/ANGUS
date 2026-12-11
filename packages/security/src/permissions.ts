
import type { PermissionLevel } from "../../contracts/src/index.js";
import { isPermissionLevel } from "./index.js";

/**
 * Extrait uniquement les permissions actives et reconnues.
 * Toute donnée invalide est ignorée.
 */
export function parseActivePermissions(
  rows: unknown
): PermissionLevel[] {
  if (!Array.isArray(rows)) {
    return [];
  }

  const permissions = new Set<PermissionLevel>();

  for (const row of rows) {
    if (
      !row ||
      typeof row !== "object" ||
      !("permission" in row) ||
      !("revoked_at" in row)
    ) {
      continue;
    }

    const record = row as {
      permission: unknown;
      revoked_at: unknown;
    };

    if (
      record.revoked_at === null &&
      isPermissionLevel(record.permission)
    ) {
      permissions.add(record.permission);
    }
  }

  return [...permissions];
}
