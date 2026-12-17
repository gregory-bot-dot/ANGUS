
import { describe, expect, it, vi } from "vitest";
import type { Mission } from "../../../packages/contracts/src/index.js";
import {
  transitionMissionStep,
  type MissionStepDatabase,
} from "./mission-step-store.js";
import {
  listMissionStepEvents,
  type MissionStepEventDatabase,
} from "./mission-step-event-store.js";

function createDatabase() {
  const mission: Mission = {
    id: "mission-history-001",
    userId: "user-001",
    title: "Mission historique",
    objective: "Vérifier la traçabilité complète.",
    status: "awaiting_approval",
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
    steps: [
      {
        id: "step-001",
        missionId: "mission-history-001",
        title: "Analyser",
        description: "Analyser la demande.",
        status: "awaiting_approval",
        skillIds: [],
        toolIds: [],
        requiredPermissions: ["prepare"],
        dependsOn: [],
      },
    ],
  };

  let storedMission = JSON.stringify(mission);

  const events: Array<Record<string, unknown>> = [];

  const database = {
    prepare: vi.fn((query: string) => {
      const statement = {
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

          if (query.includes("FROM mission_step_events")) {
            const [userId, missionId, limit] =
              statement.values;

            const results = events
              .filter(
                (event) =>
                  event.user_id === userId &&
                  event.mission_id === missionId
              )
              .sort((a, b) => {
                const dateOrder = String(b.created_at)
                  .localeCompare(String(a.created_at));

                return dateOrder !== 0
                  ? dateOrder
                  : String(b.id).localeCompare(String(a.id));
              })
              .slice(0, Number(limit));

            return { results: results as T[] };
          }

          return { results: [] as T[] };
        },
      };

      return statement;
    }),

    batch: vi.fn(async (statements: any[]) => {
      const update = statements[0];
      const insert = statements[1];

      const [
        newMissionData,
        newStatus,
        updatedAt,
        completedAt,
        missionId,
        userId,
        expectedData,
      ] = update.values;

      const current = JSON.parse(storedMission) as Mission;

      const canUpdate =
        current.id === missionId &&
        current.userId === userId &&
        storedMission === expectedData;

      if (!canUpdate) {
        return [
          { meta: { changes: 0 } },
          { meta: { changes: 0 } },
        ];
      }

      const updated = JSON.parse(
        newMissionData as string
      ) as Mission;

      expect(updated.status).toBe(newStatus);
      expect(updated.updatedAt).toBe(updatedAt);
      expect(updated.completedAt ?? null).toBe(
        completedAt ?? null
      );

      storedMission = newMissionData as string;

      const [
        id,
        eventMissionId,
        stepId,
        eventUserId,
        actorUserId,
        eventType,
        fromStatus,
        toStatus,
        createdAt,
      ] = insert.values;

      events.push({
        id,
        mission_id: eventMissionId,
        step_id: stepId,
        user_id: eventUserId,
        actor_user_id: actorUserId,
        event_type: eventType,
        from_status: fromStatus,
        to_status: toStatus,
        created_at: createdAt,
      });

      return [
        { meta: { changes: 1 } },
        { meta: { changes: 1 } },
      ];
    }),
  };

  return {
    database: database as unknown as
      MissionStepDatabase & MissionStepEventDatabase,
    getMission: () => JSON.parse(storedMission) as Mission,
    events,
    batch: database.batch,
  };
}

describe("ANGUS — Intégration transitions et historique", () => {
  it("conserve un historique cohérent de l'approbation à la réussite", async () => {
    const mock = createDatabase();

    const baseTime = new Date(
      "2026-12-16T08:00:00.000Z"
    );

    const approval = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-history-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "approve",
      },
      baseTime
    );

    expect(approval.status).toBe("updated");
    expect(mock.getMission().steps[0].status).toBe("ready");

    const start = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-history-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "start",
      },
      new Date(baseTime.getTime() + 1000)
    );

    expect(start.status).toBe("updated");
    expect(mock.getMission().steps[0].status).toBe("running");

    const completion = await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-history-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "complete",
        result: {
          content: "Analyse terminée.",
          provider: "groq",
          model: "test-model",
        },
      },
      new Date(baseTime.getTime() + 2000)
    );

    const finalMission = mock.getMission();

    expect(completion.status).toBe("updated");
    expect(finalMission.status).toBe("completed");
    expect(finalMission.steps[0].status).toBe("completed");
    expect(finalMission.steps[0].result).toEqual({
      content: "Analyse terminée.",
      provider: "groq",
      model: "test-model",
    });

    const history = await listMissionStepEvents(
      mock.database,
      "user-001",
      "mission-history-001"
    );

    expect(history).toHaveLength(3);

    expect(
      history.map((event) => event.event_type)
    ).toEqual([
      "completed",
      "started",
      "approved",
    ]);

    expect(
      history.map((event) => [
        event.from_status,
        event.to_status,
      ])
    ).toEqual([
      ["running", "completed"],
      ["ready", "running"],
      ["awaiting_approval", "ready"],
    ]);

    expect(
      history.every(
        (event) =>
          event.mission_id === "mission-history-001" &&
          event.step_id === "step-001" &&
          event.user_id === "user-001" &&
          event.actor_user_id === "user-001"
      )
    ).toBe(true);

    expect(mock.batch).toHaveBeenCalledTimes(3);
    expect(mock.events).toHaveLength(3);
  });

  it("ne révèle pas les événements à un autre utilisateur", async () => {
    const mock = createDatabase();

    await transitionMissionStep(
      mock.database,
      {
        missionId: "mission-history-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "approve",
      },
      new Date("2026-12-16T08:00:00.000Z")
    );

    const history = await listMissionStepEvents(
      mock.database,
      "another-user",
      "mission-history-001"
    );

    expect(history).toEqual([]);
  });
});
