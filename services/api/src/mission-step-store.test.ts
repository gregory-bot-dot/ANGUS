
import { describe, expect, it, vi } from "vitest";
import {
  transitionMissionStep,
  type MissionStepDatabase,
} from "./mission-step-store.js";
import type { Mission } from "../../../packages/contracts/src/index.js";

function createMission(): Mission {
  return {
    id: "mission-001",
    userId: "user-001",
    title: "Mission de test",
    objective: "Tester les transitions des étapes",
    status: "running",
    createdAt: "2026-12-13T20:00:00.000Z",
    updatedAt: "2026-12-13T20:00:00.000Z",
    steps: [
      {
        id: "step-001",
        missionId: "mission-001",
        title: "Première étape",
        description: "Étape indépendante",
        status: "ready",
        skillIds: [],
        toolIds: [],
        requiredPermissions: ["prepare"],
        dependsOn: [],
      },
      {
        id: "step-002",
        missionId: "mission-001",
        title: "Deuxième étape",
        description: "Dépend de la première",
        status: "pending",
        skillIds: [],
        toolIds: [],
        requiredPermissions: ["prepare"],
        dependsOn: ["step-001"],
      },
    ],
  };
}

function createDatabase(
  initialMission = createMission(),
  updateChanges = 1,
  beforeFirstBatch?: (mission: Mission) => Mission
) {
  let storedMission = JSON.stringify(initialMission);
  let simulatedConcurrentWrite = false;

  const events: Array<Record<string, unknown>> = [];
  const statements: Array<{
    query: string;
    values: unknown[];
  }> = [];

  const database = {
    prepare: vi.fn((query: string) => {
      const statement = {
        query,
        values: [] as unknown[],

        bind(...values: unknown[]) {
          statement.values = values;
          return statement;
        },

        async all<T>() {
          if (query.includes("SELECT mission_data")) {
            return {
              results: [
                { mission_data: storedMission },
              ] as T[],
            };
          }

          return { results: [] as T[] };
        },
      };

      statements.push(statement);
      return statement;
    }),

    batch: vi.fn(async (batchStatements: any[]) => {
      if (beforeFirstBatch && !simulatedConcurrentWrite) {
        simulatedConcurrentWrite = true;
        const concurrentMission = beforeFirstBatch(
          JSON.parse(storedMission) as Mission
        );
        storedMission = JSON.stringify(concurrentMission);
      }

      const update = batchStatements[0];
      const eventsToInsert = batchStatements.slice(1);

      const isReservation = update.query.includes("completed_at = NULL");
      const [
        newMissionData,
        newStatus,
        updatedAt,
        fourthValue,
        fifthValue,
        sixthValue,
        seventhValue,
      ] = update.values;
      const completedAt = isReservation ? null : fourthValue;
      const missionId = isReservation ? fourthValue : fifthValue;
      const userId = isReservation ? fifthValue : sixthValue;
      const expectedData = isReservation ? sixthValue : seventhValue;

      const parsed = JSON.parse(storedMission) as Mission;

      const canUpdate =
        updateChanges === 1 &&
        parsed.id === missionId &&
        parsed.userId === userId &&
        storedMission === expectedData;

      if (!canUpdate) {
        return [
          { meta: { changes: 0 } },
          { meta: { changes: 0 } },
        ];
      }

      storedMission = newMissionData as string;

      const updatedMission = JSON.parse(
        storedMission
      ) as Mission;

      expect(updatedMission.status).toBe(newStatus);
      expect(updatedMission.updatedAt).toBe(updatedAt);
      expect(updatedMission.completedAt ?? null).toBe(
        completedAt ?? null
      );

      for (const event of eventsToInsert) {
        events.push({
          id: event.values[0],
          mission_id: event.values[1],
          step_id: event.values[2],
          user_id: event.values[3],
          actor_user_id: event.values[4],
          event_type: event.values[5],
          from_status: event.values[6],
          to_status: event.values[7],
          created_at: event.values[8],
        });
      }

      return [
        { meta: { changes: 1 } },
        ...eventsToInsert.map(() => ({ meta: { changes: 1 } })),
      ];
    }),
  };

  return {
    database: database as unknown as MissionStepDatabase,
    events,
    statements,
    getMission: () => JSON.parse(storedMission) as Mission,
    batch: database.batch,
  };
}

const fixedDate = new Date(
  "2026-12-13T21:00:00.000Z"
);

describe("ANGUS — Mission step store", () => {
  it("démarre une étape prête", async () => {
    const mock = createDatabase();

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "start",
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "updated",
      stepStatus: "running",
    });

    expect(mock.getMission().steps[0].status).toBe("running");
    expect(mock.events).toHaveLength(1);
    expect(mock.events[0].event_type).toBe("started");
    expect(mock.events[0].to_status).toBe("running");
  });

  it("bloque le démarrage si une dépendance n'est pas terminée", async () => {
    const mission = createMission();
    mission.steps[1].status = "ready";

    const mock = createDatabase(mission);

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-002",
        userId: "user-001",
        transition: "start",
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "dependency_not_completed",
    });

    expect(mock.batch).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
  });

  it("autorise le démarrage après validation des dépendances", async () => {
    const mission = createMission();
    mission.steps[0].status = "completed";
    mission.steps[1].status = "ready";

    const mock = createDatabase(mission);

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-002",
        userId: "user-001",
        transition: "start",
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "updated",
      stepStatus: "running",
    });

    expect(mock.getMission().steps[1].status).toBe("running");
  });

  it("approuve une étape indépendante sans la démarrer", async () => {
    const mission = createMission();
    mission.status = "awaiting_approval";
    mission.steps[0].status = "awaiting_approval";

    const mock = createDatabase(mission);

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "approve",
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "updated",
      stepStatus: "ready",
    });

    expect(mock.getMission().steps[0].status).toBe("ready");
    expect(mock.getMission().status).toBe("planned");
    expect(mock.events[0].event_type).toBe("approved");
    expect(mock.events[0].from_status).toBe("awaiting_approval");
    expect(mock.events[0].to_status).toBe("ready");
  });

  it("garde une étape approuvée en attente si ses dépendances ne sont pas terminées", async () => {
    const mission = createMission();
    mission.status = "awaiting_approval";
    mission.steps[1].status = "awaiting_approval";

    const mock = createDatabase(mission);

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-002",
        userId: "user-001",
        transition: "approve",
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "updated",
      stepStatus: "pending",
    });

    expect(mock.getMission().steps[1].status).toBe("pending");
    expect(mock.getMission().status).toBe("planned");
    expect(mock.events[0].event_type).toBe("approved");
    expect(mock.events[0].to_status).toBe("pending");
  });

  it("reprend une étape échouée uniquement après ses dépendances et conserve les résultats précédents", async () => {
    const mission = createMission();
    mission.status = "failed";
    mission.steps[0].status = "completed";
    mission.steps[0].result = { content: "Résultat déjà validé" };
    mission.steps[1].status = "failed";
    mission.steps[1].error = "Échec précédent";

    const mock = createDatabase(mission);

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-002",
        userId: "user-001",
        transition: "retry",
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "updated",
      stepStatus: "running",
    });
    expect(mock.getMission().status).toBe("running");
    expect(mock.getMission().steps[0]).toMatchObject({
      status: "completed",
      result: { content: "Résultat déjà validé" },
    });
    expect(mock.getMission().steps[1].status).toBe("running");
    expect(mock.getMission().steps[1].error).toBeUndefined();
    expect(mock.events[0].event_type).toBe("started");
  });

  it("bloque la reprise d'une étape échouée si ses dépendances ne sont pas terminées", async () => {
    const mission = createMission();
    mission.status = "failed";
    mission.steps[0].status = "failed";
    mission.steps[1].status = "failed";
    mission.steps[1].dependsOn = ["step-001"];

    const mock = createDatabase(mission);

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-002",
        userId: "user-001",
        transition: "retry",
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "dependency_not_completed",
    });
    expect(mock.batch).not.toHaveBeenCalled();
    expect(mock.getMission().steps[1].status).toBe("failed");
  });

  it("réessaie une écriture en conflit sans écraser le résultat d'une autre étape", async () => {
    const mission = createMission();
    mission.steps[0].status = "running";
    mission.steps.push({
      id: "step-003",
      missionId: "mission-001",
      title: "Étape parallèle",
      description: "Résultat enregistré par un autre agent",
      status: "running",
      skillIds: [],
      toolIds: [],
      requiredPermissions: ["prepare"],
      dependsOn: [],
      result: undefined,
    });

    const mock = createDatabase(mission, 1, (current) => ({
      ...current,
      updatedAt: "2026-12-13T21:00:01.000Z",
      steps: current.steps.map((step) =>
        step.id === "step-003"
          ? {
              ...step,
              status: "completed",
              result: { content: "Résultat parallèle conservé" },
            }
          : step
      ),
    }));

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "complete",
        result: { content: "Premier résultat" },
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "updated",
      stepStatus: "completed",
    });
    expect(mock.batch).toHaveBeenCalledTimes(2);
    expect(mock.getMission().steps[0]).toMatchObject({
      status: "completed",
      result: { content: "Premier résultat" },
    });
    expect(mock.getMission().steps[2]).toMatchObject({
      status: "completed",
      result: { content: "Résultat parallèle conservé" },
    });
    expect(mock.events).toHaveLength(1);
    expect(mock.events[0].step_id).toBe("step-001");
  });

  it("termine une étape et conserve son résultat", async () => {
    const mission = createMission();
    mission.steps[0].status = "running";

    const mock = createDatabase(mission);

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "complete",
        result: { message: "Étape terminée" },
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "updated",
      stepStatus: "completed",
    });

    expect(mock.getMission().steps[0].result).toEqual({
      message: "Étape terminée",
    });

    expect(mock.events[0].event_type).toBe("completed");
  });

  it("déverrouille automatiquement une étape dépendante", async () => {
    const mission = createMission();
    mission.steps[0].status = "running";

    const mock = createDatabase(mission);

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "complete",
      },
      fixedDate
    );

    expect(result.status).toBe("updated");
    expect(mock.getMission().steps[1].status).toBe("ready");
  });

  it("attend toutes les dépendances avant de déverrouiller", async () => {
    const mission = createMission();

    mission.steps[0].status = "running";
    mission.steps[1].dependsOn = ["step-001", "step-003"];

    mission.steps.push({
      id: "step-003",
      missionId: "mission-001",
      title: "Troisième étape",
      description: "Deuxième dépendance",
      status: "running",
      skillIds: [],
      toolIds: [],
      requiredPermissions: ["prepare"],
      dependsOn: [],
    });

    const mock = createDatabase(mission);

    await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "complete",
      },
      fixedDate
    );

    expect(mock.getMission().steps[1].status).toBe("pending");

    await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-003",
        userId: "user-001",
        transition: "complete",
      },
      fixedDate
    );

    expect(mock.getMission().steps[1].status).toBe("ready");
  });

  it("ne déverrouille pas une étape en attente d'approbation", async () => {
    const mission = createMission();

    mission.steps[0].status = "running";
    mission.steps[1].status = "awaiting_approval";

    const mock = createDatabase(mission);

    await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "complete",
      },
      fixedDate
    );

    expect(mock.getMission().steps[1].status).toBe(
      "awaiting_approval"
    );
  });

  it("conserve l'état échoué si une autre étape parallèle se termine ensuite", async () => {
    const mission = createMission();
    mission.steps[0].status = "running";
    mission.steps[1].status = "running";
    mission.steps[1].dependsOn = [];

    const mock = createDatabase(mission);

    const failed = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "fail",
        error: "Échec d'une étape parallèle",
      },
      fixedDate
    );

    expect(failed.status).toBe("updated");
    expect(mock.getMission().status).toBe("running");

    const completed = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-002",
        userId: "user-001",
        transition: "complete",
        result: { content: "Autre étape terminée" },
      },
      fixedDate
    );

    expect(completed.status).toBe("updated");
    expect(mock.getMission().status).toBe("failed");
    expect(mock.getMission().steps[0].status).toBe("failed");
    expect(mock.getMission().steps[1].status).toBe("completed");
  });

  it("enregistre l'échec et son motif", async () => {
    const mission = createMission();
    mission.steps[0].status = "running";

    const mock = createDatabase(mission);

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "fail",
        error: "Échec du traitement",
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "updated",
      stepStatus: "failed",
    });

    expect(mock.getMission().steps[0].error).toBe(
      "Échec du traitement"
    );

    expect(mock.events[0].event_type).toBe("failed");
  });

  it("refuse une transition depuis un statut inattendu", async () => {
    const mock = createDatabase();

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "complete",
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "not_found_or_conflict",
    });

    expect(mock.batch).not.toHaveBeenCalled();
  });

  it("refuse une mission appartenant à un autre utilisateur", async () => {
    const mock = createDatabase();

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "another-user",
        transition: "start",
      },
      fixedDate
    );

    expect(result.status).toBe("not_found_or_conflict");
    expect(mock.batch).not.toHaveBeenCalled();
  });

  it("ne crée aucun événement si la mise à jour est en conflit", async () => {
    const mock = createDatabase(createMission(), 0);

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "start",
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "not_found_or_conflict",
    });

    expect(mock.events).toHaveLength(0);
  });

  it("enregistre l'événement dans la même opération batch", async () => {
    const mock = createDatabase();

    await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "start",
      },
      fixedDate
    );

    expect(mock.batch).toHaveBeenCalledTimes(1);
    expect(mock.batch.mock.calls[0][0]).toHaveLength(2);

    expect(mock.statements[0].query).toContain(
      "SELECT mission_data"
    );

    expect(mock.statements[1].query).toContain(
      "UPDATE missions"
    );
  });

  it("refuse un échec sans motif", async () => {
    const mission = createMission();
    mission.steps[0].status = "running";

    const mock = createDatabase(mission);

    await expect(
      transitionMissionStep(mock.database, {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "fail",
      })
    ).rejects.toThrow("Une erreur doit être fournie.");

    expect(mock.batch).not.toHaveBeenCalled();
  });

  it("refuse un identifiant invalide", async () => {
    const mock = createDatabase();

    await expect(
      transitionMissionStep(mock.database, {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "",
        transition: "start",
      })
    ).rejects.toThrow("Identifiant invalide.");

    expect(mock.batch).not.toHaveBeenCalled();
  });

  it("bloque le démarrage d'une étape si la mission est en pause", async () => {
    const mission = createMission();
    mission.status = "paused";

    const mock = createDatabase(mission);

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "start",
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "not_found_or_conflict",
    });

    expect(mock.batch).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
  });

  it("bloque le démarrage d'une étape si la mission est annulée", async () => {
    const mission = createMission();
    mission.status = "cancelled";

    const mock = createDatabase(mission);

    const result = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "start",
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "not_found_or_conflict",
    });

    expect(mock.batch).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
  });

  it("exécute les étapes successivement et termine la mission", async () => {
    const mock = createDatabase();

    const firstStart = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "start",
      },
      fixedDate
    );

    expect(firstStart.status).toBe("updated");
    expect(mock.getMission().steps[0].status).toBe("running");

    const firstComplete = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "complete",
        result: { content: "Première étape terminée" },
      },
      fixedDate
    );

    expect(firstComplete.status).toBe("updated");
    expect(mock.getMission().steps[0].status).toBe("completed");
    expect(mock.getMission().steps[1].status).toBe("ready");

    const secondStart = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-002",
        userId: "user-001",
        transition: "start",
      },
      fixedDate
    );

    expect(secondStart.status).toBe("updated");
    expect(mock.getMission().steps[1].status).toBe("running");

    const secondComplete = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-002",
        userId: "user-001",
        transition: "complete",
        result: { content: "Deuxième étape terminée" },
      },
      fixedDate
    );

    const finalMission = mock.getMission();

    expect(secondComplete.status).toBe("updated");
    expect(finalMission.status).toBe("completed");
    expect(finalMission.steps.every(
      (step) => step.status === "completed"
    )).toBe(true);
    expect(finalMission.completedAt).toBe(fixedDate.toISOString());

    expect(mock.events.map((event) => event.event_type)).toEqual([
      "started",
      "completed",
      "started",
      "completed",
    ]);
  });

  it("réserve atomiquement plusieurs étapes indépendantes", async () => {
    const { reserveReadyMissionSteps } = await import("./mission-step-store.js");
    const mission = createMission();
    mission.steps.push({
      id: "step-003",
      missionId: "mission-001",
      title: "Troisième étape",
      description: "Autre étape indépendante",
      status: "ready",
      skillIds: [],
      toolIds: [],
      requiredPermissions: ["prepare"],
      dependsOn: [],
    });
    const mock = createDatabase(mission);

    const result = await reserveReadyMissionSteps(
      mock.database,
      {
        missionId: "mission-001",
        userId: "user-001",
        stepIds: ["step-001", "step-003"],
      },
      fixedDate
    );

    expect(result).toEqual({
      status: "reserved",
      stepIds: ["step-001", "step-003"],
    });
    expect(mock.getMission().steps[0].status).toBe("running");
    expect(mock.getMission().steps[2].status).toBe("running");
    expect(mock.getMission().steps[1].status).toBe("pending");
    expect(mock.events).toHaveLength(2);
    expect(mock.events.map((event) => event.step_id)).toEqual([
      "step-001",
      "step-003",
    ]);
  });

  it("refuse de réserver ensemble des étapes dépendantes", async () => {
    const { reserveReadyMissionSteps } = await import("./mission-step-store.js");
    const mission = createMission();
    mission.steps[1].status = "ready";
    const mock = createDatabase(mission);

    const result = await reserveReadyMissionSteps(
      mock.database,
      {
        missionId: "mission-001",
        userId: "user-001",
        stepIds: ["step-001", "step-002"],
      },
      fixedDate
    );

    expect(result.status).toBe("dependency_not_completed");
    expect(mock.batch).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
  });

  it("ne réserve aucune étape sensible", async () => {
    const { reserveReadyMissionSteps } = await import("./mission-step-store.js");
    const mission = createMission();
    mission.steps[0].requiredPermissions = ["prepare", "modify"];
    const mock = createDatabase(mission);

    const result = await reserveReadyMissionSteps(
      mock.database,
      {
        missionId: "mission-001",
        userId: "user-001",
        stepIds: ["step-001"],
      },
      fixedDate
    );

    expect(result.status).toBe("not_found_or_conflict");
    expect(mock.batch).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
  });

  it("respecte la limite globale de cinq étapes concurrentes", async () => {
    const { reserveReadyMissionSteps } = await import("./mission-step-store.js");
    const mission = createMission();
    mission.steps[0].status = "running";
    mission.steps[1].status = "running";
    for (const id of ["step-003", "step-004", "step-005", "step-006"]) {
      mission.steps.push({
        id,
        missionId: "mission-001",
        title: `Étape ${id}`,
        description: "Étape de test",
        status: id === "step-006" ? "ready" : "running",
        skillIds: [],
        toolIds: [],
        requiredPermissions: ["prepare"],
        dependsOn: [],
      });
    }
    const mock = createDatabase(mission);

    const result = await reserveReadyMissionSteps(
      mock.database,
      {
        missionId: "mission-001",
        userId: "user-001",
        stepIds: ["step-006"],
      },
      fixedDate
    );

    expect(result.status).toBe("not_found_or_conflict");
    expect(mock.batch).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
  });


  it("suspend une étape pour demander des précisions puis conserve les réponses", async () => {
    const mock = createDatabase();
    await transitionMissionStep(mock.database, {
      missionId: "mission-001",
      stepId: "step-001",
      userId: "user-001",
      transition: "start",
    }, fixedDate);
    const waiting = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "request_input",
        questions: ["Quelles dates ?", "Quel budget ?"],
      },
      fixedDate
    );
    expect(waiting).toEqual({ status: "updated", stepStatus: "needs_input" });
    expect(mock.getMission().status).toBe("awaiting_input");

    const resumed = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "provide_input",
        answers: { "0": "Du 10 au 17 juillet", "1": "1500 euros" },
      },
      fixedDate
    );
    expect(resumed).toEqual({ status: "updated", stepStatus: "ready" });
    expect(mock.getMission().status).toBe("running");
    expect(mock.getMission().steps[0].inputAnswers).toEqual({
      "0": "Du 10 au 17 juillet",
      "1": "1500 euros",
    });
    expect(mock.events.map((event) => event.event_type)).toEqual([
      "started",
      "input_requested",
      "input_provided",
    ]);
  });

});
