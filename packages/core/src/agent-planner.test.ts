
import { describe, expect, it } from "vitest";
import type {
  Mission,
  MissionStep,
} from "../../contracts/src/index.js";
import { planMissionAgents } from "./agent-planner.js";

const permissions = ["read", "prepare", "modify"] as const;

function createStep(
  id: string,
  skillIds: string[] = [],
  dependsOn: string[] = [],
  toolIds: string[] = [],
  requiredPermissions: MissionStep["requiredPermissions"] = ["read"]
): MissionStep {
  return {
    id,
    missionId: "mission-test",
    title: `Étape ${id}`,
    description: `Description ${id}`,
    status: "ready",
    skillIds,
    toolIds,
    requiredPermissions,
    dependsOn,
  };
}

function createMission(steps: MissionStep[]): Mission {
  return {
    id: "mission-test",
    userId: "user-test",
    title: "Mission de test",
    objective: "Tester le planificateur",
    status: "planned",
    steps,
    createdAt: "2026-12-21T10:00:00.000Z",
    updatedAt: "2026-12-21T10:00:00.000Z",
  };
}

describe("ANGUS — Agent planner", () => {
  it("attribue un agent compatible à chaque étape", () => {
    const mission = createMission([
      createStep("step-1", ["recherche"]),
      createStep("step-2", ["organisation"], [], [], [
        "read",
        "prepare",
      ]),
    ]);

    const plan = planMissionAgents(mission, permissions);

    expect(plan.valid).toBe(true);
    expect(plan.assignments).toEqual([
      { stepId: "step-1", agentId: "researcher" },
      { stepId: "step-2", agentId: "planner" },
    ]);
  });

  it("affecte les étapes mixtes organisation et recherche à Planner", () => {
    const mission = createMission([
      createStep("step-mixed", ["organisation", "recherche"], [], ["web.search"], [
        "read",
        "prepare",
      ]),
    ]);

    const plan = planMissionAgents(mission, permissions);

    expect(plan.valid).toBe(true);
    expect(plan.assignments).toEqual([
      { stepId: "step-mixed", agentId: "planner" },
    ]);
  });

  it("choisit le mode séquentiel pour une chaîne de dépendances", () => {
    const mission = createMission([
      createStep("step-1"),
      createStep("step-2", [], ["step-1"]),
      createStep("step-3", [], ["step-2"]),
    ]);

    const plan = planMissionAgents(mission, permissions);

    expect(plan.valid).toBe(true);
    expect(plan.mode).toBe("sequential");
    expect(plan.executionLayers).toEqual([
      ["step-1"],
      ["step-2"],
      ["step-3"],
    ]);
  });

  it("choisit le mode parallèle pour des étapes indépendantes", () => {
    const mission = createMission([
      createStep("step-1", ["recherche"]),
      createStep("step-2", ["recherche"]),
    ]);

    const plan = planMissionAgents(mission, permissions);

    expect(plan.valid).toBe(true);
    expect(plan.mode).toBe("parallel");
    expect(plan.executionLayers).toEqual([
      ["step-1", "step-2"],
    ]);
  });

  it("choisit le mode hybride avec des étapes parallèles et dépendantes", () => {
    const mission = createMission([
      createStep("step-1", ["recherche"]),
      createStep("step-2", ["recherche"]),
      createStep("step-3", ["organisation"], ["step-1"], [], [
        "read",
        "prepare",
      ]),
    ]);

    const plan = planMissionAgents(mission, permissions);

    expect(plan.valid).toBe(true);
    expect(plan.mode).toBe("hybrid");
    expect(plan.executionLayers).toEqual([
      ["step-1", "step-2"],
      ["step-3"],
    ]);
  });

  it("prévoit toujours un agent Verifier", () => {
    const plan = planMissionAgents(
      createMission([createStep("step-1")]),
      ["read"]
    );

    expect(plan.valid).toBe(true);
    expect(plan.verifierAgentId).toBe("verifier");
  });

  it("refuse une étape sans agent disposant des permissions nécessaires", () => {
    const mission = createMission([
      createStep(
        "step-1",
        ["gestion-github"],
        [],
        ["github.file.update"],
        ["read", "prepare", "modify"]
      ),
    ]);

    const plan = planMissionAgents(
      mission,
      ["read", "prepare"]
    );

    expect(plan.valid).toBe(true);
    expect(plan.approvalRequiredStepIds).toEqual(["step-1"]);
    expect(plan.assignments).not.toContainEqual(
      expect.objectContaining({ stepId: "step-1" })
    );
  });

  it("refuse une mission sans agent Verifier disponible", () => {
    const plan = planMissionAgents(
      createMission([createStep("step-1")]),
      []
    );

    expect(plan.valid).toBe(false);
    expect(plan.errors).toContain(
      "Aucun agent Verifier disponible avec ces permissions."
    );
  });

  it("bloque une dépendance circulaire", () => {
    const mission = createMission([
      createStep("step-1", [], ["step-2"]),
      createStep("step-2", [], ["step-1"]),
    ]);

    const plan = planMissionAgents(mission, permissions);

    expect(plan.valid).toBe(false);
    expect(plan.errors).toContain(
      "Un cycle existe dans les dépendances de la mission."
    );
  });

  it("bloque une dépendance inexistante", () => {
    const mission = createMission([
      createStep("step-1", [], ["missing-step"]),
    ]);

    const plan = planMissionAgents(mission, permissions);

    expect(plan.valid).toBe(false);
  });
  it("isole les étapes sensibles pour approbation", () => {
    const mission = createMission([
      createStep("step-normal", ["recherche"]),
      createStep(
        "step-sensitive",
        ["gestion-github"],
        [],
        ["github.file.update"],
        ["read", "prepare", "modify", "sensitive"]
      ),
    ]);

    const plan = planMissionAgents(
      mission,
      ["read", "prepare", "modify", "sensitive"]
    );

    expect(plan.valid).toBe(true);
    expect(plan.approvalRequiredStepIds).toEqual(["step-sensitive"]);
    expect(plan.assignments).toContainEqual({
      stepId: "step-normal",
      agentId: "researcher",
    });
    expect(plan.assignments).not.toContainEqual(
      expect.objectContaining({ stepId: "step-sensitive" })
    );
  });

  it("ignore les étapes déjà terminées ou non exécutables lors de l'affectation", () => {
    const completed = {
      ...createStep("step-completed", ["skill-inconnue"]),
      status: "completed" as const,
      result: { content: "Déjà terminé" },
    };
    const awaitingApproval = {
      ...createStep("step-awaiting", ["skill-inconnue"]),
      status: "awaiting_approval" as const,
    };
    const failed = {
      ...createStep("step-failed", ["skill-inconnue"]),
      status: "failed" as const,
    };
    const cancelled = {
      ...createStep("step-cancelled", ["skill-inconnue"]),
      status: "cancelled" as const,
    };
    const mission = createMission([
      completed,
      awaitingApproval,
      failed,
      cancelled,
      createStep("step-ready", ["recherche"]),
    ]);

    const plan = planMissionAgents(mission, permissions);

    expect(plan.valid).toBe(true);
    expect(plan.assignments).toEqual([
      { stepId: "step-ready", agentId: "researcher" },
    ]);
    expect(plan.approvalRequiredStepIds).toEqual([]);
  });

  it("n'exige pas d'approbation pour une étape non sensible", () => {
    const mission = createMission([
      createStep("step-normal", ["recherche"]),
    ]);

    const plan = planMissionAgents(mission, permissions);

    expect(plan.valid).toBe(true);
    expect(plan.approvalRequiredStepIds).toEqual([]);
    expect(plan.assignments).toContainEqual({
      stepId: "step-normal",
      agentId: "researcher",
    });
  });
});
