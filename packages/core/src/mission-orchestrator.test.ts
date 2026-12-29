
import { describe, expect, it } from "vitest";
import type {
  Mission,
  MissionStep,
} from "../../../packages/contracts/src/index.js";
import {
  getReadyMissionStepIds,
  selectNextMissionAction,
} from "./mission-orchestrator.js";

function createStep(
  id: string,
  status: MissionStep["status"],
  dependsOn: string[] = []
): MissionStep {
  return {
    id,
    missionId: "mission-001",
    title: `Étape ${id}`,
    description: `Description ${id}`,
    status,
    skillIds: [],
    toolIds: [],
    requiredPermissions: [],
    dependsOn,
    ...(status === "completed"
      ? { result: { content: `Résultat vérifié ${id}` } }
      : {}),
  };
}

function createMission(
  steps: MissionStep[],
  status: Mission["status"] = "planned"
): Mission {
  return {
    id: "mission-001",
    userId: "user-001",
    title: "Mission de test",
    objective: "Tester l'orchestrateur",
    status,
    steps,
    createdAt: "2026-12-14T10:00:00.000Z",
    updatedAt: "2026-12-14T10:00:00.000Z",
  };
}

describe("Mission orchestrator", () => {
  it("sélectionne la première étape prête", () => {
    const mission = createMission([
      createStep("step-001", "ready"),
      createStep("step-002", "ready"),
    ]);

    expect(selectNextMissionAction(mission)).toEqual({
      action: "execute",
      stepId: "step-001",
    });
  });

  it("ne lance pas une mission en pause", () => {
    const mission = createMission(
      [createStep("step-001", "ready")],
      "paused"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "paused",
    });
  });

  it("ne lance pas une mission annulée", () => {
    const mission = createMission(
      [createStep("step-001", "ready")],
      "cancelled"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "cancelled",
    });
  });

  it("ne lance pas une mission terminée", () => {
    const mission = createMission(
      [createStep("step-001", "completed")],
      "completed"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "completed",
    });
  });

  it("ne lance pas une mission en brouillon", () => {
    const mission = createMission(
      [createStep("step-001", "ready")],
      "draft"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "not_started",
    });
  });

  it("exige une approbation pour une étape en attente", () => {
    const mission = createMission(
      [createStep("step-001", "awaiting_approval")],
      "awaiting_approval"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "approval_required",
      stepId: "step-001",
    });
  });

  it("signale une étape déjà en cours", () => {
    const mission = createMission(
      [createStep("step-001", "running")],
      "running"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "in_progress",
      stepId: "step-001",
    });
  });

  it("relance automatiquement une étape échouée par indisponibilité temporaire du fournisseur", () => {
    const failedStep = createStep("step-001", "failed");
    failedStep.error = "Fournisseur IA ai-hub : provider temporarily unavailable (HTTP 502).";
    const mission = createMission([failedStep], "failed");

    expect(selectNextMissionAction(mission)).toEqual({
      action: "retry_transient",
      stepId: "step-001",
    });
  });

  it("relance automatiquement une étape échouée par limite de débit HTTP 429", () => {
    const failedStep = createStep("step-001", "failed");
    failedStep.error = "Fournisseur IA ai-hub : quota or rate limit reached (HTTP 429).";
    const mission = createMission([failedStep], "failed");

    expect(selectNextMissionAction(mission)).toEqual({
      action: "retry_transient",
      stepId: "step-001",
    });
  });


  it("autorise une révision finale documentaire sans rejouer les dépendances, mais pas une action sensible", () => {
    const done = createStep("research", "completed");
    const final = createStep("final", "failed", ["research"]);
    final.title = "Vérification finale et livraison";
    final.error = "Vérification refusée : Sources non officielles et insuffisamment vérifiées.";
    const mission = createMission([done, final], "failed");
    expect(selectNextMissionAction(mission)).toEqual({action:"retry_revision",stepId:"final"});
    final.requiredPermissions = ["modify"];
    expect(selectNextMissionAction(mission)).toEqual({action:"retry_requires_approval",stepId:"final"});
    final.requiredPermissions = ["prepare"];
    done.status = "pending";
    expect(selectNextMissionAction(mission)).toEqual({action:"retry_requires_approval",stepId:"final"});
  });
  it("conserve l'approbation pour les échecs qui ne sont pas temporaires", () => {
    const mission = createMission(
      [createStep("step-001", "failed")],
      "failed"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "retry_requires_approval",
      stepId: "step-001",
    });
  });

  it("signale les étapes qui attendent leurs dépendances", () => {
    const mission = createMission([
      createStep("step-001", "ready"),
      createStep("step-002", "pending", ["step-001"]),
    ]);

    expect(selectNextMissionAction(mission)).toEqual({
      action: "execute",
      stepId: "step-001",
    });
  });

  it("signale une étape qui attend une dépendance", () => {
    const mission = createMission([
      createStep("step-001", "pending"),
      createStep("step-002", "pending", ["step-001"]),
    ]);

    expect(selectNextMissionAction(mission)).toEqual({
      action: "waiting_dependencies",
      stepIds: ["step-002"],
    });
  });

  it("signale une mission entièrement terminée", () => {
    const mission = createMission(
      [
        createStep("step-001", "completed"),
        createStep("step-002", "skipped"),
      ],
      "completed"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "completed",
    });
  });

  it("bloque les identifiants d'étape dupliqués", () => {
    const mission = createMission([
      createStep("step-001", "ready"),
      createStep("step-001", "pending"),
    ]);

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une étape rattachée à une autre mission", () => {
    const step = createStep("step-001", "ready");
    step.missionId = "mission-foreign";

    expect(selectNextMissionAction(createMission([step])).action)
      .toBe("blocked");
  });

  it("bloque une dépendance inexistante", () => {
    const mission = createMission([
      createStep("step-001", "pending", ["missing-step"]),
    ]);

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque les dépendances dupliquées", () => {
    const mission = createMission([
      createStep("step-001", "pending"),
      createStep("step-002", "pending", [
        "step-001",
        "step-001",
      ]),
    ]);

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une dépendance circulaire", () => {
    const mission = createMission([
      createStep("step-001", "pending", ["step-002"]),
      createStep("step-002", "pending", ["step-001"]),
    ]);

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission planned avec une étape running", () => {
    const mission = createMission(
      [createStep("step-001", "running")],
      "planned"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission running avec une étape en attente d'approbation", () => {
    const mission = createMission(
      [createStep("step-001", "awaiting_approval")],
      "running"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission awaiting_approval sans étape correspondante", () => {
    const mission = createMission(
      [createStep("step-001", "ready")],
      "awaiting_approval"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission running avec une étape failed", () => {
    const mission = createMission(
      [createStep("step-001", "failed")],
      "running"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission planned avec une étape awaiting_approval", () => {
    const mission = createMission(
      [createStep("step-001", "awaiting_approval")],
      "planned"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission awaiting_approval avec une étape failed", () => {
    const mission = createMission(
      [createStep("step-001", "failed")],
      "awaiting_approval"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission failed sans étape failed", () => {
    const mission = createMission(
      [createStep("step-001", "ready")],
      "failed"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission completed avec une étape encore prête", () => {
    const mission = createMission(
      [createStep("step-001", "ready")],
      "completed"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission completed sans aucune étape", () => {
    const mission = createMission([], "completed");

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("accepte une mission planned avec des étapes prêtes", () => {
    const mission = createMission(
      [createStep("step-001", "ready")],
      "planned"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "execute",
      stepId: "step-001",
    });
  });

  it("accepte une mission running avec une étape running", () => {
    const mission = createMission(
      [createStep("step-001", "running")],
      "running"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "in_progress",
      stepId: "step-001",
    });
  });

  it("accepte une mission awaiting_approval avec une étape correspondante", () => {
    const mission = createMission(
      [createStep("step-001", "awaiting_approval")],
      "awaiting_approval"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "approval_required",
      stepId: "step-001",
    });
  });

  it("bloque une mission running lorsque toutes ses étapes sont terminées", () => {
    const mission = createMission(
      [
        createStep("step-001", "completed"),
        createStep("step-002", "skipped"),
      ],
      "running"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission planned dont toutes les étapes sont terminées", () => {
    const mission = createMission(
      [
        createStep("step-001", "completed"),
        createStep("step-002", "skipped"),
      ],
      "planned"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission planned sans aucune étape", () => {
    const mission = createMission([], "planned");

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("laisse terminer une étape déjà lancée après l'échec d'une sœur", () => {
    const mission = createMission(
      [
        createStep("step-001", "failed"),
        createStep("step-002", "running"),
        createStep("step-003", "ready"),
      ],
      "running"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "in_progress",
      stepId: "step-002",
    });
  });

  it("autorise la reprise d'une mission failed avec des étapes non exécutées", () => {
    const mission = createMission(
      [
        createStep("step-001", "failed"),
        createStep("step-002", "ready"),
        createStep("step-003", "pending"),
      ],
      "failed"
    );

    expect(selectNextMissionAction(mission)).toEqual({
      action: "retry_requires_approval",
      stepId: "step-001",
    });
  });

  it("bloque une mission paused avec une étape running", () => {
    const mission = createMission(
      [createStep("step-001", "running")],
      "paused"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission planned avec une étape cancelled", () => {
    const mission = createMission(
      [
        createStep("step-001", "cancelled"),
        createStep("step-002", "ready"),
      ],
      "planned"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission planned avec une étape skipped", () => {
    const mission = createMission(
      [
        createStep("step-001", "skipped"),
        createStep("step-002", "ready"),
      ],
      "planned"
    );

    expect(selectNextMissionAction(mission).action).toBe("blocked");
  });

  it("bloque une mission terminée si une étape completed n'a aucun résultat", () => {
    const step = createStep("step-001", "completed");
    delete step.result;

    const mission = createMission([step], "completed");

    expect(selectNextMissionAction(mission)).toEqual({
      action: "blocked",
      reason:
        "Le statut général de la mission est incohérent avec celui de ses étapes.",
    });
  });

  describe("getReadyMissionStepIds", () => {
    it("retourne toutes les étapes prêtes dans leur ordre", () => {
      const mission = createMission([
        createStep("step-001", "ready"),
        createStep("step-002", "ready"),
        createStep("step-003", "pending"),
      ]);

      expect(getReadyMissionStepIds(mission)).toEqual([
        "step-001",
        "step-002",
      ]);
    });

    it("exclut une étape dont la dépendance n'est pas terminée", () => {
      const mission = createMission([
        createStep("step-001", "pending"),
        createStep("step-002", "ready", ["step-001"]),
        createStep("step-003", "ready"),
      ]);

      expect(getReadyMissionStepIds(mission)).toEqual([
        "step-003",
      ]);
    });

    it("sélectionne les étapes indépendantes même si une autre est en cours", () => {
      const mission = createMission(
        [
          createStep("step-001", "running"),
          createStep("step-002", "ready"),
          createStep("step-003", "ready", ["step-001"]),
          createStep("step-004", "ready"),
        ],
        "running"
      );

      expect(getReadyMissionStepIds(mission)).toEqual([
        "step-002",
        "step-004",
      ]);
    });

    it("ne planifie aucune nouvelle étape après un échec pendant le drainage", () => {
      const mission = createMission(
        [
          createStep("step-001", "failed"),
          createStep("step-002", "running"),
          createStep("step-003", "ready"),
        ],
        "running"
      );

      expect(getReadyMissionStepIds(mission)).toEqual([]);
      expect(selectNextMissionAction(mission)).toEqual({
        action: "in_progress",
        stepId: "step-002",
      });
    });

    it.each([
      ["paused", "ready"],
      ["awaiting_approval", "awaiting_approval"],
      ["failed", "failed"],
      ["cancelled", "ready"],
    ] as const)(
      "ne sélectionne rien pour une mission %s",
      (status, stepStatus) => {
        const mission = createMission(
          [createStep("step-001", stepStatus)],
          status
        );

        expect(getReadyMissionStepIds(mission)).toEqual([]);
      }
    );

    it("ne sélectionne rien si la structure est invalide", () => {
      const step = createStep("step-001", "ready");
      step.dependsOn = ["missing-step"];

      const mission = createMission([step]);

      expect(getReadyMissionStepIds(mission)).toEqual([]);
    });
  });
  it("suspend la mission tant qu'une étape attend des précisions", () => {
    const mission = createMission(
      [createStep("step-001", "needs_input"), createStep("step-002", "ready")],
      "awaiting_input"
    );
    expect(selectNextMissionAction(mission)).toEqual({
      action: "awaiting_input",
      stepId: "step-001",
    });
    expect(getReadyMissionStepIds(mission)).toEqual([]);
  });

  it("laisse terminer une étape parallèle mais ne lance rien de nouveau pendant une clarification", () => {
    const mission = createMission(
      [createStep("step-001", "needs_input"), createStep("step-002", "running")],
      "running"
    );
    expect(selectNextMissionAction(mission)).toEqual({
      action: "in_progress",
      stepId: "step-002",
    });
    expect(getReadyMissionStepIds(mission)).toEqual([]);
  });

});
