
import { describe, expect, it } from "vitest";
import type { SkillManifest } from "../../skills/src/index.js";
import { ToolRegistry } from "../../tools/src/registry.js";
import {
  filterSkillsByToolAccess,
  getAvailableSkills,
  getSkillsForMessage,
} from "./skills.js";

const createSkill = (
  tools: string[] = []
): SkillManifest => ({
  id: "test-skill",
  name: "Compétence de test",
  description: "Vérifie les accès aux outils.",
  version: "1.0.0",
  instructions: "Instructions de test.",
  tools,
  permissions: ["prepare"],
  tags: ["test"],
});

const createToolRegistry = (): ToolRegistry => {
  const registry = new ToolRegistry();

  registry.register({
    id: "test.read",
    name: "Lecture de test",
    description: "Outil de lecture pour les tests.",
    requiredPermissions: ["read"],
  });

  return registry;
};

describe("ANGUS CORE — intégration des compétences", () => {
  it("sélectionne plusieurs compétences adaptées à une demande", () => {
    const skills = getSkillsForMessage(
      "Recherche des informations puis rédige un document",
      ["read", "prepare"]
    );

    expect(skills.map((skill) => skill.id)).toEqual([
      "recherche",
      "redaction",
    ]);
  });

  it("respecte les permissions lors de la sélection", () => {
    const skills = getSkillsForMessage(
      "Recherche puis rédige un document",
      ["read"]
    );

    expect(skills.map((skill) => skill.id)).toEqual([
      "recherche",
    ]);
  });

  it("expose uniquement les compétences autorisées", () => {
    const skills = getAvailableSkills(["prepare"]);

    expect(skills.map((skill) => skill.id)).toEqual([
      "organisation",
      "redaction",
    ]);
  });

  it("ne sélectionne aucune compétence pour un message vide", () => {
    expect(getSkillsForMessage("", ["read", "prepare"])).toEqual([]);
  });

  it("autorise une compétence lorsque son outil et ses permissions sont valides", () => {
    const skills = filterSkillsByToolAccess(
      [createSkill(["test.read"])],
      ["prepare", "read"],
      createToolRegistry()
    );

    expect(skills).toHaveLength(1);
  });

  it("bloque une compétence qui utilise un outil inconnu", () => {
    const skills = filterSkillsByToolAccess(
      [createSkill(["unknown.tool"])],
      ["prepare", "read"],
      createToolRegistry()
    );

    expect(skills).toEqual([]);
  });

  it("bloque une compétence si la permission de son outil manque", () => {
    const skills = filterSkillsByToolAccess(
      [createSkill(["test.read"])],
      ["prepare"],
      createToolRegistry()
    );

    expect(skills).toEqual([]);
  });

  it("bloque une compétence si plusieurs outils ne sont pas tous autorisés", () => {
    const skills = filterSkillsByToolAccess(
      [createSkill(["test.read", "unknown.tool"])],
      ["prepare", "read"],
      createToolRegistry()
    );

    expect(skills).toEqual([]);
  });
});
