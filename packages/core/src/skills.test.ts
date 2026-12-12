
import { describe, expect, it } from "vitest";
import {
  getAvailableSkills,
  getSkillsForMessage,
} from "./skills.js";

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
});
