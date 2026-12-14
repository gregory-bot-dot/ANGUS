
import { describe, expect, it } from "vitest";
import {
  selectNextMissionAction,
} from "./mission-orchestrator.js";
import type {
  Mission,
  MissionStep,
} from "../../contracts/src/index.js";

function createStep(
  id: string,
  status: MissionStep["status"] = "ready",
  dependsOn: string[] = []
): MissionStep {
  return {
    id,
    missionId: "mission-1",
    title: `Étape ${id}`,
    description: `Description ${id}`,
    status,
    skillIds: [],
    toolIds: [],
    requiredPermissions: ["read"],
    dependsOn,
  };
}

function createMission(
  steps: MissionStep[],
  status: Mission["status"] = "planned"
): Mission {
  return {
    id: "mission-1",
    userId: "user-1",
    title: "Mission de test",
    objective: "Tester l'orchestrateur",
    status,
    steps,
    createdAt: "2026-12-14T10:00:00.000Z",
    updatedAt: "2026-12-14T10:00:00.000Z",
  };
}

describe("selectNextMissionAction", () => {
  it("sélectionne la première étape prête", () => {
    const mission = createMission([
      createStep("step-1"),
      createStep("step-2"),
    ]);

    expect(selectNextMissionAction(mission)).toEqual({
      action: "execute",
      stepId: "step-1",
    });
  });

  it("signale une mission en pause", () => {
    expect(
      selectNextMissionAction(
        createMission([createStep("step-1")], "paused")
      )
    ).toEqual({ action: "paused" });
  });

  it("signale une mission annulée", () => {
    expect(
      selectNextMissionAction(
        createMission([createStep("step-1", "cancelled")], "cancelled")
      )
    ).toEqual({ action: "cancelled" });
  });

  it("signale une mission brouillon", () => {
    expect(
      selectNextMissionAction(
        createMission([createStep("step-1")], "draft")
      )
    ).toEqual({ action: "not_started" });
  });

  it("demande une approbation explicite", () => {
    expect(
      selectNextMissionAction(
        createMission(
          [createStep("step-1", "awaiting_approval")],
          "awaiting_approval"
        )
      )
    ).toEqual({
      action: "approval_required",
      stepId: "step-1",
    });
  });

  it("signale une étape déjà en cours", () => {
    expect(
      selectNextMissionAction(
        createMission(
          [createStep("step-1", "running")],
          "running"
        )
      )
    ).toEqual({
      action: "in_progress",
      stepId: "step-1",
    });
  });

  it("demande une approbation avant une reprise après échec", () => {
    expect(
      selectNextMissionAction(
        createMission(
          [createStep("step-1", "failed")],
          "failed"
        )
      )
    ).toEqual({
      action: "retry_requires_approval",
      stepId: "step-1",
    });
  });

  it("signale les étapes qui attendent leurs dépendances", () => {
    expect(
      selectNextMissionAction(
        createMission([
          createStep("step-1", "completed"),
          createStep("step-2", "pending", ["step-1"]),
        ])
      )
    ).toEqual({
      action: "blocked",
      reason: expect.any(String),
    });
  });

  it("sélectionne une étape prête même si une autre attend une dépendance", () => {
    expect(
      selectNextMissionAction(
        createMission([
          createStep("step-1", "pending", ["step-2"]),
          createStep("step-2", "ready"),
        ])
      )
    ).toEqual({
      action: "execute",
      stepId: "step-2",
    });
  });

  it("signale une mission entièrement terminée", () => {
    expect(
      selectNextMissionAction(
        createMission(
          [
            createStep("step-1", "completed"),
            createStep("step-2", "skipped"),
          ],
          "completed"
        )
      )
    ).toEqual({ action: "completed" });
  });

  it("bloque une structure de mission invalide", () => {
    const mission = createMission([
      createStep("step-1", "ready", ["missing"]),
    ]);

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une étape prête dont les dépendances ne sont pas terminées", () => {
    const mission = createMission([
      createStep("step-1", "pending"),
      createStep("step-2", "ready", ["step-1"]),
    ]);

    expect(selectNextMissionAction(mission)).toEqual({
      action: "waiting_dependencies",
      stepIds: ["step-2"],
    });
  });

  it("bloque une mission planned avec une étape running", () => {
    const mission = createMission(
      [createStep("step-1", "running")],
      "planned"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission running avec une étape awaiting_approval", () => {
    const mission = createMission(
      [createStep("step-1", "awaiting_approval")],
      "running"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission awaiting_approval sans étape en attente", () => {
    const mission = createMission(
      [createStep("step-1", "ready")],
      "awaiting_approval"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission completed avec une étape non terminée", () => {
    const mission = createMission(
      [createStep("step-1", "ready")],
      "completed"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission running contenant une étape failed", () => {
    const mission = createMission(
      [createStep("step-1", "failed")],
      "running"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("accepte une mission planned avec une étape ready", () => {
    expect(
      selectNextMissionAction(
        createMission([createStep("step-1", "ready")], "planned")
      )
    ).toEqual({
      action: "execute",
      stepId: "step-1",
    });
  });

  it("accepte une mission running avec une étape running", () => {
    expect(
      selectNextMissionAction(
        createMission([createStep("step-1", "running")], "running")
      )
    ).toEqual({
      action: "in_progress",
      stepId: "step-1",
    });
  });

  it("accepte une mission awaiting_approval avec une étape en attente", () => {
    expect(
      selectNextMissionAction(
        createMission(
          [createStep("step-1", "awaiting_approval")],
          "awaiting_approval"
        )
      )
    ).toEqual({
      action: "approval_required",
      stepId: "step-1",
    });
  });

  it("rejette les identifiants d'étape dupliqués", () => {
    const mission = createMission([
      createStep("step-1"),
      createStep("step-1"),
    ]);

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("rejette une étape appartenant à une autre mission", () => {
    const step = createStep("step-1");
    step.missionId = "mission-2";

    expect(
      selectNextMissionAction(createMission([step])).action
    ).toBe("blocked");
  });

  it("rejette une dépendance inexistante", () => {
    expect(
      selectNextMissionAction(
        createMission([
          createStep("step-1", "pending", ["missing"]),
        ])
      ).action
    ).toBe("blocked");
  });

  it("rejette les dépendances dupliquées", () => {
    expect(
      selectNextMissionAction(
        createMission([
          createStep("step-1", "pending"),
          createStep("step-2", "ready", ["step-1", "step-1"]),
        ])
      ).action
    ).toBe("blocked");
  });

  it("rejette une dépendance vers soi-même", () => {
    expect(
      selectNextMissionAction(
        createMission([
          createStep("step-1", "pending", ["step-1"]),
        ])
      ).action
    ).toBe("blocked");
  });

  it("rejette une dépendance circulaire simple", () => {
    expect(
      selectNextMissionAction(
        createMission([
          createStep("step-1", "pending", ["step-2"]),
          createStep("step-2", "pending", ["step-1"]),
        ])
      ).action
    ).toBe("blocked");
  });

  it("rejette une dépendance circulaire sur plusieurs étapes", () => {
    expect(
      selectNextMissionAction(
        createMission([
          createStep("step-1", "pending", ["step-2"]),
          createStep("step-2", "pending", ["step-3"]),
          createStep("step-3", "pending", ["step-1"]),
        ])
      ).action
    ).toBe("blocked");
  });
});
