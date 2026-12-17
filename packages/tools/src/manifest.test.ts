
import { describe, expect, it } from "vitest";
import { validateToolManifest } from "./manifest.js";

const validTool = {
  id: "calendar.read",
  name: "Lecture du calendrier",
  description: "Permet de consulter le calendrier.",
  requiredPermissions: ["read"],
  inputSchema: {
    calendarId: {
      type: "string",
      required: true,
      description: "Identifiant du calendrier.",
      maxLength: 128,
    },
  },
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

  it("refuse un schéma d'entrée absent", () => {
    const { inputSchema, ...tool } = validTool;

    const result = validateToolManifest(tool);

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Schéma d'entrée de l'outil invalide."
    );
  });

  it("refuse un type de champ inconnu", () => {
    const result = validateToolManifest({
      ...validTool,
      inputSchema: {
        calendarId: {
          type: "object",
          required: true,
          description: "Identifiant du calendrier.",
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Type invalide pour calendarId."
    );
  });

  it("refuse un champ obligatoire sans indicateur boolean", () => {
    const result = validateToolManifest({
      ...validTool,
      inputSchema: {
        calendarId: {
          type: "string",
          required: "yes",
          description: "Identifiant du calendrier.",
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Indicateur required invalide pour calendarId."
    );
  });

  it("refuse une longueur maximale invalide", () => {
    const result = validateToolManifest({
      ...validTool,
      inputSchema: {
        calendarId: {
          type: "string",
          required: true,
          description: "Identifiant du calendrier.",
          maxLength: 0,
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Longueur maximale invalide pour calendarId."
    );
  });

  it("refuse une description de champ vide", () => {
    const result = validateToolManifest({
      ...validTool,
      inputSchema: {
        calendarId: {
          type: "string",
          required: true,
          description: " ",
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Description obligatoire pour calendarId."
    );
  });

  it("refuse plus de 50 paramètres", () => {
    const inputSchema = Object.fromEntries(
      Array.from({ length: 51 }, (_, index) => [
        `field${index}`,
        {
          type: "string",
          required: false,
          description: "Paramètre de test.",
        },
      ])
    );

    const result = validateToolManifest({
      ...validTool,
      inputSchema,
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Un outil ne peut pas définir plus de 50 paramètres."
    );
  });

  it("refuse les propriétés supplémentaires d'un paramètre", () => {
    const result = validateToolManifest({
      ...validTool,
      inputSchema: {
        calendarId: {
          type: "string",
          required: true,
          description: "Identifiant du calendrier.",
          adminOverride: true,
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Propriété non autorisée pour calendarId."
    );
  });

  it("refuse une description de paramètre supérieure à 500 caractères", () => {
    const result = validateToolManifest({
      ...validTool,
      inputSchema: {
        calendarId: {
          type: "string",
          required: true,
          description: "A".repeat(501),
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Description obligatoire pour calendarId."
    );
  });
});
