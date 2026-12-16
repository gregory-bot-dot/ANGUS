
import { describe, expect, it } from "vitest";
import type { SkillManifest } from "../../skills/src/manifest.js";
import { ToolRegistry } from "../../tools/src/registry.js";
import { validateSkillToolAccess } from "./tool-access.js";

const createSkill = (
  overrides: Partial<SkillManifest> = {}
): SkillManifest => ({
  id: "calendar-helper",
  name: "Assistant calendrier",
  description: "Aide à organiser le calendrier.",
  version: "1.0.0",
  instructions: "Prépare des propositions.",
  tools: ["calendar.read"],
  permissions: ["read"],
  tags: ["calendar"],
  ...overrides,
});

const createRegistry = (): ToolRegistry => {
  const registry = new ToolRegistry();

  registry.register({
    id: "calendar.read",
    name: "Lire le calendrier",
    description: "Consulte les événements.",
    requiredPermissions: ["read"],
    inputSchema: {},
  });

  registry.register({
    id: "calendar.modify",
    name: "Modifier le calendrier",
    description: "Modifie les événements.",
    requiredPermissions: ["modify"],
    inputSchema: {},
  });

  return registry;
};

describe("ANGUS CORE — Validation des accès aux outils", () => {
  it("autorise une compétence et son outil avec les permissions requises", () => {
    const result = validateSkillToolAccess(
      createSkill(),
      createRegistry(),
      ["read"]
    );

    expect(result.authorized).toBe(true);
    expect(result.toolIds).toEqual(["calendar.read"]);
    expect(result.approvalRequiredToolIds).toEqual([]);
    expect(result.errors).toEqual([]);
  });

  it("bloque une compétence si un outil est inconnu", () => {
    const result = validateSkillToolAccess(
      createSkill({ tools: ["unknown.tool"] }),
      createRegistry(),
      ["read"]
    );

    expect(result.authorized).toBe(false);
    expect(result.toolIds).toEqual([]);
    expect(result.errors).toContain(
      "Outil inconnu : unknown.tool."
    );
  });

  it("bloque un outil si sa permission manque", () => {
    const result = validateSkillToolAccess(
      createSkill({ tools: ["calendar.modify"] }),
      createRegistry(),
      ["read"]
    );

    expect(result.authorized).toBe(false);
    expect(result.toolIds).toEqual([]);
    expect(result.errors).toContain(
      "Permission insuffisante pour l'outil : calendar.modify."
    );
  });

  it("bloque la compétence si ses propres permissions manquent", () => {
    const result = validateSkillToolAccess(
      createSkill({ permissions: ["read", "modify"] }),
      createRegistry(),
      ["read"]
    );

    expect(result.authorized).toBe(false);
    expect(result.toolIds).toEqual([]);
    expect(result.errors).toContain(
      "Les permissions de la compétence sont insuffisantes."
    );
  });

  it("bloque toute la compétence si un seul outil est interdit", () => {
    const result = validateSkillToolAccess(
      createSkill({
        tools: ["calendar.read", "calendar.modify"],
      }),
      createRegistry(),
      ["read"]
    );

    expect(result.authorized).toBe(false);
    expect(result.toolIds).toEqual([]);
    expect(result.errors).toHaveLength(1);
  });

  it("exige toutes les permissions d'un outil", () => {
    const registry = new ToolRegistry();

    registry.register({
      id: "calendar.secure",
      name: "Calendrier sécurisé",
      description: "Accès protégé.",
      requiredPermissions: ["read", "sensitive"],
      inputSchema: {},
    });

    const result = validateSkillToolAccess(
      createSkill({ tools: ["calendar.secure"] }),
      registry,
      ["read"]
    );

    expect(result.authorized).toBe(false);
    expect(result.toolIds).toEqual([]);
  });

  it("ne modifie pas les outils déclarés dans la compétence", () => {
    const skill = createSkill();
    const originalTools = [...skill.tools];

    validateSkillToolAccess(
      skill,
      createRegistry(),
      ["read"]
    );

    expect(skill.tools).toEqual(originalTools);
  });

  it("retourne une liste indépendante des outils autorisés", () => {
    const result = validateSkillToolAccess(
      createSkill(),
      createRegistry(),
      ["read"]
    );

    result.toolIds.push("unauthorized.tool");

    expect(result.authorized).toBe(true);
    expect(result.toolIds).toContain("unauthorized.tool");
  });

  it("signale un outil de modification nécessitant une approbation", () => {
    const result = validateSkillToolAccess(
      createSkill({
        tools: ["calendar.modify"],
        permissions: ["modify"],
      }),
      createRegistry(),
      ["modify"]
    );

    expect(result.authorized).toBe(true);
    expect(result.toolIds).toEqual(["calendar.modify"]);
    expect(result.approvalRequiredToolIds).toEqual([
      "calendar.modify",
    ]);
    expect(result.errors).toEqual([]);
  });

  it("signale un outil sensible nécessitant une approbation", () => {
    const registry = new ToolRegistry();

    registry.register({
      id: "account.sensitive",
      name: "Action sensible",
      description: "Effectue une action sensible.",
      requiredPermissions: ["sensitive"],
      inputSchema: {},
    });

    const result = validateSkillToolAccess(
      createSkill({
        tools: ["account.sensitive"],
        permissions: ["sensitive"],
      }),
      registry,
      ["sensitive"]
    );

    expect(result.authorized).toBe(true);
    expect(result.toolIds).toEqual(["account.sensitive"]);
    expect(result.approvalRequiredToolIds).toEqual([
      "account.sensitive",
    ]);
    expect(result.errors).toEqual([]);
  });
});
