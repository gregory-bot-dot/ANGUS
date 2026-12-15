
import { describe, expect, it } from "vitest";
import { calculateMissionProgress } from "./mission-progress.js";
import type { Mission, MissionStep } from "../../contracts/src/index.js";

function createStep(
  id: string,
  status: MissionStep["status"]
): MissionStep {
  return {
    id,
    missionId: "mission-001",
    title: `Étape ${id}`,
    description: "Test",
    status,
    skillIds: [],
    toolIds: [],
    requiredPermissions: [],
    dependsOn: [],
  };
}

function createMission(steps: MissionStep[]): Mission {
  return {
    id: "mission-001",
    userId: "user-001",
    title: "Mission de test",
    objective: "Vérifier la progression",
    status: "running",
    steps,
    createdAt: "2026-12-15T10:00:00.000Z",
    updatedAt: "2026-12-15T10:00:00.000Z",
  };
}

describe("Calcul de progression des missions", () => {
  it("calcule le pourcentage et les compteurs", () => {
    const mission = createMission([
      createStep("1", "completed"),
      createStep("2", "skipped"),
      createStep("3", "ready"),
      createStep("4", "running"),
      createStep("5", "awaiting_approval"),
      createStep("6", "pending"),
      createStep("7", "failed"),
      createStep("8", "cancelled"),
    ]);

    expect(calculateMissionProgress(mission)).toEqual({
      totalSteps: 8,
      completedSteps: 1,
      readySteps: 1,
      runningSteps: 1,
      awaitingApprovalSteps: 1,
      pendingSteps: 1,
      failedSteps: 1,
      skippedSteps: 1,
      cancelledSteps: 1,
      percentage: 25,
    });
  });

  it("renvoie zéro pour une mission sans étape", () => {
    expect(
      calculateMissionProgress(createMission([]))
    ).toEqual({
      totalSteps: 0,
      completedSteps: 0,
      readySteps: 0,
      runningSteps: 0,
      awaitingApprovalSteps: 0,
      pendingSteps: 0,
      failedSteps: 0,
      skippedSteps: 0,
      cancelledSteps: 0,
      percentage: 0,
    });
  });

  it("compte les étapes ignorées comme terminées", () => {
    const mission = createMission([
      createStep("1", "completed"),
      createStep("2", "skipped"),
      createStep("3", "completed"),
      createStep("4", "skipped"),
    ]);

    expect(
      calculateMissionProgress(mission).percentage
    ).toBe(100);
  });

  it("ne compte pas les étapes annulées comme terminées", () => {
    const mission = createMission([
      createStep("1", "completed"),
      createStep("2", "cancelled"),
    ]);

    expect(
      calculateMissionProgress(mission).percentage
    ).toBe(50);
  });

  it("arrondit le pourcentage à l'entier le plus proche", () => {
    const mission = createMission([
      createStep("1", "completed"),
      createStep("2", "ready"),
      createStep("3", "ready"),
    ]);

    expect(
      calculateMissionProgress(mission).percentage
    ).toBe(33);
  });
});
