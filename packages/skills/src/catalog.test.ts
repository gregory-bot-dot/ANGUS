
import { describe, expect, it } from "vitest";
import { createDefaultSkillRegistry } from "./catalog.js";

describe("ANGUS SKILL CATALOG", () => {
  it("charge les cinq compétences intégrées", () => {
    const registry = createDefaultSkillRegistry();

    expect(registry.size).toBe(5);
    expect(registry.has("organisation")).toBe(true);
    expect(registry.has("recherche")).toBe(true);
    expect(registry.has("redaction")).toBe(true);
    expect(registry.has("gestion-missions")).toBe(true);
    expect(registry.has("gestion-github")).toBe(true);
  });

  it("associe les outils aux compétences concernées", () => {
    const registry = createDefaultSkillRegistry();

    for (const skill of registry.list()) {
      if (skill.id === "gestion-missions") {
        expect(skill.tools).toEqual([
          "mission.pause",
          "mission.resume",
          "mission.cancel",
          "mission.step.execute-ai",
          "mission.step.retry-ai",
        ]);
      } else if (skill.id === "gestion-github") {
        expect(skill.tools).toEqual([
          "github.file.update",
        ]);
      } else if (skill.id === "recherche") {
        expect(skill.tools).toEqual(["web.search"]);
      } else {
        expect(skill.tools).toEqual([]);
      }
    }
  });

  it("filtre les compétences selon les permissions exactes", () => {
    const registry = createDefaultSkillRegistry();

    const readSkills = registry.availableForPermissions(["read"]);
    const prepareSkills = registry.availableForPermissions(["prepare"]);
    const modifySkills = registry.availableForPermissions(["modify"]);

    expect(readSkills.map((skill) => skill.id)).toEqual([
      "recherche",
    ]);

    expect(prepareSkills.map((skill) => skill.id)).toEqual([
      "organisation",
      "redaction",
    ]);

    expect(modifySkills.map((skill) => skill.id)).toEqual([
      "gestion-missions",
      "gestion-github",
    ]);
  });
});
