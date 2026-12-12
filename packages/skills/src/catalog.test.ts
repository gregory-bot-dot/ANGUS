
import { describe, expect, it } from "vitest";
import { createDefaultSkillRegistry } from "./catalog.js";

describe("ANGUS SKILL CATALOG", () => {
  it("charge les trois compétences intégrées", () => {
    const registry = createDefaultSkillRegistry();

    expect(registry.size).toBe(3);
    expect(registry.has("organisation")).toBe(true);
    expect(registry.has("recherche")).toBe(true);
    expect(registry.has("redaction")).toBe(true);
  });

  it("ne déclare aucun outil exécutable par défaut", () => {
    const registry = createDefaultSkillRegistry();

    for (const skill of registry.list()) {
      expect(skill.tools).toEqual([]);
    }
  });

  it("filtre les compétences selon les permissions exactes", () => {
    const registry = createDefaultSkillRegistry();

    const readSkills = registry.availableForPermissions(["read"]);
    const prepareSkills = registry.availableForPermissions(["prepare"]);

    expect(readSkills.map((skill) => skill.id)).toEqual([
      "recherche",
    ]);

    expect(prepareSkills.map((skill) => skill.id)).toEqual([
      "organisation",
      "redaction",
    ]);
  });
});
