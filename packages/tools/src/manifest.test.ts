
import { describe, expect, it } from "vitest";
import { validateToolManifest } from "./manifest.js";

const validTool = {
  id: "calendar.read",
  name: "Lecture du calendrier",
  description: "Permet de consulter le calendrier.",
  requiredPermissions: ["read"],
};

describe("ANGUS — Validation des outils", () => {
  it("accepte un outil correctement défini", () => {
    expect(validateToolManifest(validTool)).toEqual({
      valid: true,
      errors: [],
    });
  });

  it("refuse une définition invalide", () => {
    expect(validateToolManifest(null).valid).toBe(false);
  });

  it("refuse un identifiant mal formé", () => {
    const result = validateToolManifest({
      ...validTool,
      id: "Calendar Read",
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Identifiant d'outil invalide."
    );
  });

  it("refuse un nom vide", () => {
    const result = validateToolManifest({
      ...validTool,
      name: " ",
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Nom de l'outil obligatoire."
    );
  });

  it("refuse une description vide", () => {
    const result = validateToolManifest({
      ...validTool,
      description: "",
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Description de l'outil obligatoire."
    );
  });

  it("refuse les permissions vides", () => {
    const result = validateToolManifest({
      ...validTool,
      requiredPermissions: [],
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Permissions de l'outil invalides."
    );
  });

  it("refuse les permissions inconnues", () => {
    const result = validateToolManifest({
      ...validTool,
      requiredPermissions: ["admin"],
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Permissions de l'outil invalides."
    );
  });

  it("refuse les permissions dupliquées", () => {
    const result = validateToolManifest({
      ...validTool,
      requiredPermissions: ["read", "read"],
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Permissions de l'outil invalides."
    );
  });

  it("accepte plusieurs permissions autorisées", () => {
    const result = validateToolManifest({
      ...validTool,
      requiredPermissions: ["read", "prepare"],
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });
});
