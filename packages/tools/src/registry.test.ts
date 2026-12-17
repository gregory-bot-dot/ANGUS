
import { describe, expect, it } from "vitest";
import { ToolRegistry } from "./registry.js";

const createTool = (overrides = {}) => ({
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
  ...overrides,
});

describe("ANGUS — ToolRegistry", () => {
  it("enregistre un outil valide", () => {
    const registry = new ToolRegistry();

    registry.register(createTool());

    expect(registry.size).toBe(1);
    expect(registry.has("calendar.read")).toBe(true);
  });

  it("retrouve un outil par son identifiant", () => {
    const registry = new ToolRegistry();
    registry.register(createTool());

    expect(registry.get("calendar.read")?.name).toBe(
      "Lecture du calendrier"
    );
  });

  it("refuse les identifiants en double", () => {
    const registry = new ToolRegistry();
    registry.register(createTool());

    expect(() => registry.register(createTool())).toThrow(
      "existe déjà"
    );

    expect(registry.size).toBe(1);
  });

  it("refuse un manifeste invalide", () => {
    const registry = new ToolRegistry();

    expect(() => registry.register(null)).toThrow();
    expect(registry.size).toBe(0);
  });

  it("liste les outils enregistrés", () => {
    const registry = new ToolRegistry();

    registry.register(createTool());
    registry.register(
      createTool({
        id: "tasks.prepare",
        name: "Préparation des tâches",
        requiredPermissions: ["prepare"],
      })
    );

    expect(registry.list()).toHaveLength(2);
  });

  it("refuse les outils inconnus", () => {
    const registry = new ToolRegistry();

    expect(registry.isAuthorized("unknown.tool", ["read"])).toBe(
      false
    );
  });

  it("autorise un outil si sa permission est accordée", () => {
    const registry = new ToolRegistry();
    registry.register(createTool());

    expect(registry.isAuthorized("calendar.read", ["read"])).toBe(
      true
    );
  });

  it("refuse un outil si sa permission manque", () => {
    const registry = new ToolRegistry();
    registry.register(
      createTool({
        requiredPermissions: ["modify"],
      })
    );

    expect(registry.isAuthorized("calendar.read", ["read"])).toBe(
      false
    );
  });

  it("exige toutes les permissions requises", () => {
    const registry = new ToolRegistry();

    registry.register(
      createTool({
        requiredPermissions: ["read", "modify"],
      })
    );

    expect(
      registry.isAuthorized("calendar.read", ["read"])
    ).toBe(false);

    expect(
      registry.isAuthorized("calendar.read", ["read", "modify"])
    ).toBe(true);
  });

  it("filtre les outils selon les permissions accordées", () => {
    const registry = new ToolRegistry();

    registry.register(createTool());

    registry.register(
      createTool({
        id: "tasks.modify",
        requiredPermissions: ["modify"],
      })
    );

    expect(registry.availableForPermissions(["read"])).toHaveLength(
      1
    );

    expect(
      registry.availableForPermissions(["read", "modify"])
    ).toHaveLength(2);
  });

  it("protège le manifeste contre les modifications externes", () => {
    const registry = new ToolRegistry();
    const tool = createTool();

    registry.register(tool);

    tool.requiredPermissions.push("sensitive");

    expect(
      registry.get("calendar.read")?.requiredPermissions
    ).toEqual(["read"]);
  });

  it("protège les données retournées par get et list", () => {
    const registry = new ToolRegistry();
    registry.register(createTool());

    registry.get("calendar.read")!.requiredPermissions.push(
      "sensitive"
    );

    registry.list()[0].requiredPermissions.push("modify");

    expect(
      registry.get("calendar.read")?.requiredPermissions
    ).toEqual(["read"]);
  });

  it("protège le schéma contre les modifications externes", () => {
    const registry = new ToolRegistry();
    const tool = createTool();

    registry.register(tool);

    tool.inputSchema.calendarId.description =
      "Schéma modifié de l'extérieur.";

    expect(
      registry.get("calendar.read")?.inputSchema.calendarId.description
    ).toBe("Identifiant du calendrier.");
  });

  it("protège le schéma retourné par get et list", () => {
    const registry = new ToolRegistry();
    registry.register(createTool());

    registry.get("calendar.read")!.inputSchema.calendarId.description =
      "Modification via get.";

    registry.list()[0].inputSchema.calendarId.description =
      "Modification via list.";

    expect(
      registry.get("calendar.read")?.inputSchema.calendarId.description
    ).toBe("Identifiant du calendrier.");
  });

  it("supprime un outil enregistré", () => {
    const registry = new ToolRegistry();

    registry.register(createTool());

    expect(registry.unregister("calendar.read")).toBe(true);
    expect(registry.has("calendar.read")).toBe(false);
    expect(registry.size).toBe(0);
  });

  it("retourne false si l'outil à supprimer n'existe pas", () => {
    const registry = new ToolRegistry();

    expect(registry.unregister("unknown.tool")).toBe(false);
  });

  it("vide complètement le registre", () => {
    const registry = new ToolRegistry();

    registry.register(createTool());
    registry.register(createTool({ id: "tasks.prepare" }));

    registry.clear();

    expect(registry.size).toBe(0);
    expect(registry.list()).toEqual([]);
  });
});
