
import { describe, expect, it } from "vitest";
import {
  hasPermission,
  canPerformAction,
  isPermissionLevel,
  isPermissionList,
  isAuthenticatedContext,
} from "./index.js";

describe("ANGUS Security", () => {
  it("autorise une permission accordée", () => {
    expect(hasPermission(["read"], "read")).toBe(true);
  });

  it("refuse une permission non accordée", () => {
    expect(hasPermission(["read"], "modify")).toBe(false);
  });

  it("n'accorde pas automatiquement les permissions supérieures", () => {
    expect(canPerformAction(["read"], "modify")).toBe(false);
  });

  it("refuse une modification sans confirmation", () => {
  expect(canPerformAction(["modify"], "modify")).toBe(false);
});

it("autorise une modification après confirmation", () => {
  expect(canPerformAction(["modify"], "modify", true)).toBe(true);
});
it("refuse une modification sans confirmation", () => {
  expect(canPerformAction(["modify"], "modify")).toBe(false);
});

it("autorise une modification après confirmation", () => {
  expect(canPerformAction(["modify"], "modify", true)).toBe(true);
});

it("autorise la lecture sans confirmation", () => {
  expect(canPerformAction(["read"], "read")).toBe(true);
});

it("autorise la préparation sans confirmation", () => {
  expect(canPerformAction(["prepare"], "prepare")).toBe(true);
});

it("refuse une action sensible sans confirmation", () => {
  it("refuse une action sensible sans confirmation", () => {
    expect(canPerformAction(["sensitive"], "sensitive")).toBe(false);
  });

  it("autorise une action sensible après confirmation", () => {
    expect(
      canPerformAction(["sensitive"], "sensitive", true)
    ).toBe(true);
  });

  it("reconnaît une permission valide", () => {
    expect(isPermissionLevel("read")).toBe(true);
  });

  it("refuse une permission inconnue", () => {
    expect(isPermissionLevel("admin")).toBe(false);
  });

  it("refuse une valeur qui n'est pas une chaîne", () => {
    expect(isPermissionLevel(null)).toBe(false);
  });

  it("reconnaît une liste de permissions valides", () => {
    expect(isPermissionList(["read", "modify"])).toBe(true);
  });

  it("refuse une liste contenant une permission inconnue", () => {
    expect(isPermissionList(["read", "admin"])).toBe(false);
  });

  it("refuse une valeur qui n'est pas une liste", () => {
    expect(isPermissionList("read")).toBe(false);
  });
});

describe("Authenticated context", () => {
  const validContext = {
    identity: {
      userId: "user-001",
      issuer: "https://securetoken.google.com/angus",
      authenticatedAt: "2026-12-10T00:00:00.000Z",
    },
    permissions: ["read", "modify"],
  };

  it("accepte un contexte authentifié valide", () => {
    expect(isAuthenticatedContext(validContext)).toBe(true);
  });

  it("refuse un contexte absent", () => {
    expect(isAuthenticatedContext(null)).toBe(false);
  });

  it("refuse une identité sans utilisateur", () => {
    expect(
      isAuthenticatedContext({
        ...validContext,
        identity: { ...validContext.identity, userId: "" },
      })
    ).toBe(false);
  });

  it("refuse une identité sans émetteur", () => {
    expect(
      isAuthenticatedContext({
        ...validContext,
        identity: { ...validContext.identity, issuer: "" },
      })
    ).toBe(false);
  });

  it("refuse une permission inconnue", () => {
    expect(
      isAuthenticatedContext({
        ...validContext,
        permissions: ["read", "admin"],
      })
    ).toBe(false);
  });

  it("refuse une liste de permissions absente", () => {
    expect(
      isAuthenticatedContext({
        identity: validContext.identity,
      })
    ).toBe(false);
  });
});
