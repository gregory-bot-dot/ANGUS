
import { describe, expect, it } from "vitest";
import { parseActivePermissions } from "./permissions.js";

describe("parseActivePermissions", () => {
  it("retourne les permissions actives reconnues", () => {
    const result = parseActivePermissions([
      { permission: "read", revoked_at: null },
      { permission: "modify", revoked_at: null },
    ]);

    expect(result).toEqual(["read", "modify"]);
  });

  it("ignore les permissions révoquées", () => {
    const result = parseActivePermissions([
      { permission: "read", revoked_at: "2026-12-11T10:00:00Z" },
    ]);

    expect(result).toEqual([]);
  });

  it("ignore les permissions inconnues", () => {
    const result = parseActivePermissions([
      { permission: "admin", revoked_at: null },
    ]);

    expect(result).toEqual([]);
  });

  it("ignore les lignes mal formées", () => {
    const result = parseActivePermissions([
      null,
      {},
      { permission: "read" },
      "read",
    ]);

    expect(result).toEqual([]);
  });

  it("élimine les doublons", () => {
    const result = parseActivePermissions([
      { permission: "read", revoked_at: null },
      { permission: "read", revoked_at: null },
    ]);

    expect(result).toEqual(["read"]);
  });

  it("retourne une liste vide si les données sont invalides", () => {
    expect(parseActivePermissions(null)).toEqual([]);
    expect(parseActivePermissions(undefined)).toEqual([]);
    expect(parseActivePermissions("invalid")).toEqual([]);
  });
});
