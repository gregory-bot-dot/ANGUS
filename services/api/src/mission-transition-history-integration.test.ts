
import { describe, expect, it } from "vitest";
import {
  transitionMission,
  type MissionTransitionDatabase,
} from "./mission-transitions.js";
import {
  listMissionEvents,
  type MissionEventDatabase,
} from "./mission-event-store.js";

function createDatabase() {
  let missionStatus = "planned";

  const events: Array<Record<string, unknown>> = [];

  const database = {
    prepare(query: string) {
      const statement = {
        values: [] as unknown[],

        bind(...values: unknown[]) {
          statement.values = values;
          return statement;
        },

        async all<T>() {
          if (query.includes("FROM mission_events")) {
            const [userId, missionId, limit] =
              statement.values as [string, string, number];

            return {
              results: events
                .filter(
                  (event) =>
                    event.user_id === userId &&
                    event.mission_id === missionId
                )
                .sort((a, b) =>
                  String(b.created_at).localeCompare(
                    String(a.created_at)
                  )
                )
                .slice(0, limit) as T[],
            };
          }

          return { results: [] as T[] };
        },
      };

      return statement;
    },

    async batch(statements: any[]) {
      const update = statements[0];
      const event = statements[1];

      const [
        nextStatus,
        ,
        ,
        ,
        missionId,
        userId,
        expectedStatus,
      ] = update.values;

      if (
        missionId !== "mission-001" ||
        userId !== "user-001" ||
        missionStatus !== expectedStatus
      ) {
        return [
          { meta: { changes: 0 } },
          { meta: { changes: 0 } },
        ];
      }

      missionStatus = String(nextStatus);

      const [
        id,
        eventMissionId,
        eventUserId,
        actorUserId,
        eventType,
        fromStatus,
        toStatus,
        createdAt,
      ] = event.values;

      events.push({
        id,
        mission_id: eventMissionId,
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
    },
  };

  return {
    database: database as unknown as
      MissionTransitionDatabase & MissionEventDatabase,
    getStatus: () => missionStatus,
  };
}

describe("ANGUS — Intégration transitions et historique", () => {
  it("trace pause, reprise et annulation dans l'ordre", async () => {
    const mock = createDatabase();

    const paused = await transitionMission(
      mock.database,
      {
        missionId: "mission-001",
        userId: "user-001",
        transition: "pause",
        expectedStatus: "planned",
      },
      new Date("2026-12-16T08:00:00.000Z")
    );

    expect(paused).toEqual({
      status: "updated",
      toStatus: "paused",
    });
    expect(mock.getStatus()).toBe("paused");

    const resumed = await transitionMission(
      mock.database,
      {
        missionId: "mission-001",
        userId: "user-001",
        transition: "resume",
        expectedStatus: "paused",
      },
      new Date("2026-12-16T08:01:00.000Z")
    );

    expect(resumed).toEqual({
      status: "updated",
      toStatus: "planned",
    });
    expect(mock.getStatus()).toBe("planned");

    const cancelled = await transitionMission(
      mock.database,
      {
        missionId: "mission-001",
        userId: "user-001",
        transition: "cancel",
        expectedStatus: "planned",
      },
      new Date("2026-12-16T08:02:00.000Z")
    );

    expect(cancelled).toEqual({
      status: "updated",
      toStatus: "cancelled",
    });
    expect(mock.getStatus()).toBe("cancelled");

    const history = await listMissionEvents(
      mock.database,
      "user-001",
      "mission-001"
    );

    expect(history).toHaveLength(3);

    expect(
      history.map((event) => event.event_type)
    ).toEqual([
      "cancelled",
      "resumed",
      "paused",
    ]);

    expect(
      history.map((event) => [
        event.from_status,
        event.to_status,
      ])
    ).toEqual([
      ["planned", "cancelled"],
      ["paused", "planned"],
      ["planned", "paused"],
    ]);

    expect(
      history.every(
        (event) => event.actor_user_id === "user-001"
      )
    ).toBe(true);
  });

  it("ne révèle pas l'historique à un autre utilisateur", async () => {
    const mock = createDatabase();

    await transitionMission(mock.database, {
      missionId: "mission-001",
      userId: "user-001",
      transition: "pause",
      expectedStatus: "planned",
    });

    const history = await listMissionEvents(
      mock.database,
      "another-user",
      "mission-001"
    );

    expect(history).toEqual([]);
  });

  it("ne modifie pas une mission si son état a changé", async () => {
    const mock = createDatabase();

    await transitionMission(mock.database, {
      missionId: "mission-001",
      userId: "user-001",
      transition: "pause",
      expectedStatus: "planned",
    });

    const conflict = await transitionMission(
      mock.database,
      {
        missionId: "mission-001",
        userId: "user-001",
        transition: "pause",
        expectedStatus: "planned",
      }
    );

    expect(conflict).toEqual({
      status: "not_found_or_conflict",
    });

    expect(mock.getStatus()).toBe("paused");
  });
});
