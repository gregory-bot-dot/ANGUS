
import { describe, expect, it } from "vitest";
import type {
  Mission,
  MissionStep,
} from "../../contracts/src/index.js";
import { selectNextMissionAction } from "./mission-orchestrator.js";

const createStep = (
  id: string,
  status: MissionStep["status"],
  dependsOn: string[] = []
): MissionStep => ({
  id,
  missionId: "mission-001",
  title: id,
  description: "Étape de test.",
  status,
  skillIds: [],
  toolIds: [],
  requiredPermissions: ["read"],
  dependsOn,
});

const createMission = (
  status: Mission["status"],
  steps: MissionStep[]
): Mission => ({
  id: "mission-001",
  userId: "user-123",
  title: "Mission de test",
  objective: "Tester l'orchestration.",
  status,
  steps,
  createdAt: "2026-12-14T10:00:00.000Z",
  updatedAt: "2026-12-14T10:00:00.000Z",
});

describe("ANGUS CORE — Mission orchestrator", () => {
  it("sélectionne la première étape prête", () => {
    const mission = createMission("planned", [
      createStep("step-1", "ready"),
      createStep("step-2", "ready"),
    ]);

    expect(selectNextMissionAction(mission)).toEqual({
      action: "execute",
      stepId: "step-1",
    });
  });

  it("ne lance rien lorsque la mission est en pause", () => {
    expect(
      selectNextMissionAction(
        createMission("paused", [createStep("step-1", "ready")])
      )
    ).toEqual({ action: "paused" });
  });

  it("ne lance rien lorsque la mission est annulée", () => {
    expect(
      selectNextMissionAction(
        createMission("cancelled", [createStep("step-1", "ready")])
      )
    ).toEqual({ action: "cancelled" });
  });

  it("ne lance rien lorsque la mission est terminée", () => {
    expect(
      selectNextMissionAction(
        createMission("completed", [createStep("step-1", "completed")])
      )
    ).toEqual({ action: "completed" });
  });

  it("identifie une mission qui n'a pas démarré", () => {
    expect(
      selectNextMissionAction(
        createMission("draft", [createStep("step-1", "ready")])
      )
    ).toEqual({ action: "not_started" });
  });

  it("demande une approbation avant toute exécution", () => {
    expect(
      selectNextMissionAction(
        createMission("awaiting_approval", [
          createStep("step-1", "awaiting_approval"),
          createStep("step-2", "ready"),
        ])
      )
    ).toEqual({
      action: "approval_required",
      stepId: "step-1",
    });
  });

  it("détecte une étape déjà en cours", () => {
    expect(
      selectNextMissionAction(
        createMission("running", [
          createStep("step-1", "running"),
        ])
      )
    ).toEqual({
      action: "in_progress",
      stepId: "step-1",
    });
  });

  it("exige une nouvelle approbation pour reprendre une étape échouée", () => {
    expect(
      selectNextMissionAction(
        createMission("failed", [
          createStep("step-1", "failed"),
        ])
      )
    ).toEqual({
      action: "retry_requires_approval",
      stepId: "step-1",
    });
  });

  it("attend les dépendances non terminées", () => {
    expect(
      selectNextMissionAction(
        createMission("planned", [
          createStep("step-1", "running"),
          createStep("step-2", "pending", ["step-1"]),
        ])
      )
    ).toEqual({
      action: "in_progress",
      stepId: "step-1",
    });
  });

  it("signale les étapes qui attendent leurs dépendances", () => {
    expect(
      selectNextMissionAction(
        createMission("planned", [
          createStep("step-1", "pending", ["step-2"]),
          createStep("step-2", "ready"),
        ])
      )
    ).toEqual({
      action: "waiting_dependencies",
      stepIds: ["step-1"],
    });
  });

  it("considère une mission entièrement terminée comme complétée", () => {
    expect(
      selectNextMissionAction(
        createMission("running", [
          createStep("step-1", "completed"),
          createStep("step-2", "skipped"),
        ])
      )
    ).toEqual({ action: "completed" });
  });

  it("bloque une structure de mission invalide", () => {
    const invalidMission = {
      ...createMission("planned", []),
      steps: null,
    } as unknown as Mission;

    expect(
      selectNextMissionAction(invalidMission)
    ).toMatchObject({
      action: "blocked",
    });
  });

  it("ne sélectionne pas une étape prête dont les dépendances ne sont pas terminées", () => {
    expect(
      selectNextMissionAction(
        createMission("planned", [
          createStep("step-1", "ready", ["step-2"]),
          createStep("step-2", "failed"),
        ])
      )
    ).toMatchObject({
      action: "blocked",
    });
  });
});
