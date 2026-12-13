
import { describe, expect, it } from "vitest";
import { parseAIPlannedMission } from "./mission-plan-parser.js";

const allowedSkills = ["organisation", "recherche"];

const validPlan = {
  title: "Organiser un projet",
  objective: "Préparer le lancement du projet.",
  clarificationQuestions: [],
  steps: [
    {
      title: "Faire les recherches",
      description: "Collecter les informations utiles.",
      skillIds: ["recherche"],
      dependsOn: [],
    },
    {
      title: "Organiser les tâches",
      description: "Définir les priorités.",
      skillIds: ["organisation"],
      dependsOn: [0],
    },
  ],
};

describe("ANGUS API — Parseur de missions IA", () => {
  it("accepte une mission valide", () => {
    const result = parseAIPlannedMission(
      JSON.stringify(validPlan),
      allowedSkills
    );

    expect(result.status).toBe("ready");

    if (result.status === "ready") {
      expect(result.plan.title).toBe("Organiser un projet");
      expect(result.plan.steps).toHaveLength(2);
      expect(result.plan.steps[1].dependsOn).toEqual([0]);
    }
  });

  it("demande des précisions sans créer d'étapes", () => {
    const result = parseAIPlannedMission(
      JSON.stringify({
        title: "Projet",
        objective: "Objectif du projet.",
        clarificationQuestions: ["Quelle est la date limite ?"],
        steps: [],
      }),
      allowedSkills
    );

    expect(result).toEqual({
      status: "clarification",
      questions: ["Quelle est la date limite ?"],
    });
  });

  it("refuse un JSON invalide", () => {
    expect(() =>
      parseAIPlannedMission("{json invalide", allowedSkills)
    ).toThrow("JSON valide");
  });

  it("refuse une réponse trop volumineuse", () => {
    expect(() =>
      parseAIPlannedMission("x".repeat(32001), allowedSkills)
    ).toThrow("trop volumineuse");
  });

  it("refuse les champs supplémentaires", () => {
    expect(() =>
      parseAIPlannedMission(
        JSON.stringify({
          ...validPlan,
          toolIds: ["outil.inventé"],
        }),
        allowedSkills
      )
    ).toThrow("Format de mission invalide");
  });

  it("refuse une compétence non autorisée", () => {
    const plan = structuredClone(validPlan);
    plan.steps[0].skillIds = ["competence-inconnue"];

    expect(() =>
      parseAIPlannedMission(JSON.stringify(plan), allowedSkills)
    ).toThrow("Compétences non autorisées");
  });

  it("refuse une dépendance vers une étape future", () => {
    const plan = structuredClone(validPlan);
    plan.steps[0].dependsOn = [1];

    expect(() =>
      parseAIPlannedMission(JSON.stringify(plan), allowedSkills)
    ).toThrow("Dépendances invalides");
  });

  it("refuse une dépendance vers soi-même", () => {
    const plan = structuredClone(validPlan);
    plan.steps[1].dependsOn = [1];

    expect(() =>
      parseAIPlannedMission(JSON.stringify(plan), allowedSkills)
    ).toThrow("Dépendances invalides");
  });

  it("refuse les compétences dupliquées", () => {
    const plan = structuredClone(validPlan);
    plan.steps[0].skillIds = ["recherche", "recherche"];

    expect(() =>
      parseAIPlannedMission(JSON.stringify(plan), allowedSkills)
    ).toThrow("Compétences non autorisées");
  });

  it("refuse les dépendances dupliquées", () => {
    const plan = structuredClone(validPlan);
    plan.steps[1].dependsOn = [0, 0];

    expect(() =>
      parseAIPlannedMission(JSON.stringify(plan), allowedSkills)
    ).toThrow("Dépendances invalides");
  });

  it("refuse une mission sans étape", () => {
    expect(() =>
      parseAIPlannedMission(
        JSON.stringify({
          title: "Projet",
          objective: "Objectif.",
          clarificationQuestions: [],
          steps: [],
        }),
        allowedSkills
      )
    ).toThrow("aucune étape");
  });

  it("refuse une demande de clarification contenant des étapes", () => {
    expect(() =>
      parseAIPlannedMission(
        JSON.stringify({
          ...validPlan,
          clarificationQuestions: ["Quelle date ?"],
        }),
        allowedSkills
      )
    ).toThrow("ne peut pas contenir d'étapes");
  });
});
