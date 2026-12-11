
import { describe, expect, it, vi } from "vitest";
import {
  loadUserPermissions,
  type PermissionsDatabase,
} from "./permissions.js";

function createDatabase(rows: unknown[]) {
  const all = vi.fn().mockResolvedValue({
    results: rows,
  });

  const bind = vi.fn().mockReturnValue({ all });
  const prepare = vi.fn().mockReturnValue({ bind });

  return {
    database: { prepare } as unknown as PermissionsDatabase,
    prepare,
    bind,
    all,
  };
}

describe("loadUserPermissions", () => {
  it("charge les permissions actives de l'utilisateur", async () => {
    const mock = createDatabase([
      { permission: "read", revoked_at: null },
      { permission: "modify", revoked_at: null },
    ]);

    const result = await loadUserPermissions(
      mock.database,
      "firebase-user-123"
    );

    expect(result).toEqual(["read", "modify"]);
    expect(mock.bind).toHaveBeenCalledWith("firebase-user-123");
  });

  it("ne retourne aucun droit si aucune permission existe", async () => {
    const mock = createDatabase([]);

    const result = await loadUserPermissions(
      mock.database,
      "firebase-user-123"
    );

    expect(result).toEqual([]);
  });

  it("refuse un identifiant utilisateur vide", async () => {
    const mock = createDatabase([]);

    await expect(
      loadUserPermissions(mock.database, " ")
    ).rejects.toThrow("Identifiant utilisateur invalide.");

    expect(mock.prepare).not.toHaveBeenCalled();
  });

  it("refuse un résultat D1 invalide", async () => {
    const database = {
      prepare: () => ({
        bind: () => ({
          all: async () => ({}),
        }),
      }),
    } as unknown as PermissionsDatabase;

    await expect(
      loadUserPermissions(database, "firebase-user-123")
    ).rejects.toThrow("Résultat D1 invalide.");
  });

  it("propage les erreurs de la base de données", async () => {
    const database = {
      prepare: () => ({
        bind: () => ({
          all: async () => {
            throw new Error("D1 indisponible");
          },
        }),
      }),
    } as unknown as PermissionsDatabase;

    await expect(
      loadUserPermissions(database, "firebase-user-123")
    ).rejects.toThrow("D1 indisponible");
  });
});
