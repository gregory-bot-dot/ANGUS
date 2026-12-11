
import { describe, expect, it, vi } from "vitest";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";

const identity = {
  userId: "firebase-user-123",
  issuer: "https://securetoken.google.com/angus-project",
  authenticatedAt: "2026-12-11T10:00:00.000Z",
};

function createDatabase(rows: unknown[]) {
  const all = vi.fn().mockResolvedValue({ results: rows });
  const bind = vi.fn().mockReturnValue({ all });
  const prepare = vi.fn().mockReturnValue({ bind });

  return {
    database: { prepare } as unknown as PermissionsDatabase,
    bind,
    prepare,
  };
}

describe("buildAuthenticatedContext", () => {
  it("construit le contexte avec les permissions D1", async () => {
    const mock = createDatabase([
      { permission: "read", revoked_at: null },
      { permission: "prepare", revoked_at: null },
    ]);

    const result = await buildAuthenticatedContext(
      identity,
      mock.database
    );

    expect(result.identity).toEqual(identity);
    expect(result.permissions).toEqual(["read", "prepare"]);
    expect(mock.bind).toHaveBeenCalledWith(identity.userId);
  });

  it("ne donne aucun droit si aucune permission n'existe", async () => {
    const mock = createDatabase([]);

    const result = await buildAuthenticatedContext(
      identity,
      mock.database
    );

    expect(result.permissions).toEqual([]);
  });

  it("refuse une identité invalide", async () => {
    const mock = createDatabase([]);

    await expect(
      buildAuthenticatedContext(
        { ...identity, userId: " " },
        mock.database
      )
    ).rejects.toThrow("Identité authentifiée invalide.");

    expect(mock.prepare).not.toHaveBeenCalled();
  });

  it("propage une erreur D1", async () => {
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
      buildAuthenticatedContext(identity, database)
    ).rejects.toThrow("D1 indisponible");
  });
});
