
import { describe, expect, it } from "vitest";
import { buildMissionPlanInput } from "./mission-plan-builder.js";
import type { AIPlannedMission } from "./mission-plan-parser.js";

const plan: AIPlannedMission = {
  title: "Organiser un projet",
  objective: "Préparer son lancement.",
  clarificationQuestions: [],
  steps: [
    {
      title: "Faire les recherches",
      description: "Collecter les informations.",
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

const metadata = {
  id: "mission-test-1",
  createdAt: "2026-12-13T18:00:00.000Z",
};

describe("ANGUS — Constructeur de missions", () => {
  it("convertit correctement les étapes et dépendances", () => {
    const result = buildMissionPlanInput(plan, metadata);

    expect(result.id).toBe(metadata.id);
    expect(result.steps[0].id).toBe("step-1");
    expect(result.steps[1].id).toBe("step-2");
    expect(result.steps[1].dependsOn).toEqual(["step-1"]);
  });

  it("ne sélectionne aucun outil automatiquement", () => {
    const result = buildMissionPlanInput(plan, metadata);

    expect(result.steps.every(
      (step) => step.toolIds.length === 0
    )).toBe(true);
  });

  it("conserve les compétences sélectionnées", () => {
    const result = buildMissionPlanInput(plan, metadata);

    expect(result.steps[0].skillIds).toEqual(["recherche"]);
    expect(result.steps[1].skillIds).toEqual(["organisation"]);
  });

  it("refuse un identifiant de mission vide", () => {
    expect(() =>
      buildMissionPlanInput(plan, {
        ...metadata,
        id: " ",
      })
    ).toThrow("Métadonnées de mission invalides");
  });

  it("refuse une date invalide", () => {
    expect(() =>
      buildMissionPlanInput(plan, {
        ...metadata,
        createdAt: "date-invalide",
      })
    ).toThrow("Métadonnées de mission invalides");
  });

  it("refuse une mission sans étape", () => {
    expect(() =>
      buildMissionPlanInput(
        { ...plan, steps: [] },
        metadata
      )
    ).toThrow("au moins une étape");
  });

  it("refuse une dépendance vers une étape future", () => {
    const invalidPlan: AIPlannedMission = {
      ...plan,
      steps: [
        { ...plan.steps[0], dependsOn: [1] },
        plan.steps[1],
      ],
    };

    expect(() =>
      buildMissionPlanInput(invalidPlan, metadata)
    ).toThrow("Dépendances invalides");
  });
});
