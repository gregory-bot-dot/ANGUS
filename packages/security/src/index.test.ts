
import { describe, expect, it } from "vitest";
import {
  hasPermission,
  canPerformAction,
  isPermissionLevel,
  isPermissionList,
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

  it("autorise une modification si la permission existe", () => {
    expect(canPerformAction(["modify"], "modify")).toBe(true);
  });

  it("refuse une action sensible sans confirmation", () => {
    expect(canPerformAction(["sensitive"], "sensitive")).toBe(false);
  });

  it("autorise une action sensible après confirmation", () => {
    expect(
      canPerformAction(["sensitive"], "sensitive", true)
    ).toBe(true);
  });
});
