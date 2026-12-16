
import { describe, expect, it, vi } from "vitest";
import {
  listMissionStepEvents,
  type MissionStepEventDatabase,
} from "./mission-step-event-store.js";

function createDatabase(results: unknown[] = []) {
  const calls: Array<{
    query: string;
    values: unknown[];
  }> = [];

  const database = {
    prepare: vi.fn((query: string) => {
      const statement = {
        values: [] as unknown[],

        bind(...values: unknown[]) {
          statement.values = values;
          return statement;
        },

        async all<T>() {
          return { results: results as T[] };
        },
      };

      calls.push({
        query,
        values: statement.values,
      });

      statement.bind = (...values: unknown[]) => {
        statement.values = values;
        calls[calls.length - 1].values = values;
        return statement;
      };

      return statement;
    }),
  };

  return {
    database: database as unknown as MissionStepEventDatabase,
    calls,
  };
}

const sampleEvent = {
  id: "step-event-001",
  mission_id: "mission-001",
  step_id: "step-001",
  user_id: "user-001",
  actor_user_id: "user-001",
  event_type: "approved" as const,
  from_status: "awaiting_approval",
  to_status: "ready",
  created_at: "2026-12-16T08:00:00.000Z",
};

describe("ANGUS — Mission step event store", () => {
  it("récupère l'historique détaillé des étapes", async () => {
    const mock = createDatabase([sampleEvent]);

    const result = await listMissionStepEvents(
      mock.database,
      "user-001",
      "mission-001"
    );

    expect(result).toEqual([sampleEvent]);
    expect(mock.database.prepare).toHaveBeenCalledTimes(1);

    expect(mock.calls[0].values).toEqual([
      "user-001",
      "mission-001",
      100,
    ]);
  });

  it("filtre obligatoirement par utilisateur et mission", async () => {
    const mock = createDatabase();

    await listMissionStepEvents(
      mock.database,
      "user-001",
      "mission-001"
    );

    expect(mock.calls[0].query).toContain(
      "FROM mission_step_events"
    );
    expect(mock.calls[0].query).toContain(
      "WHERE user_id = ?"
    );
    expect(mock.calls[0].query).toContain(
      "AND mission_id = ?"
    );
  });

  it("respecte la limite demandée", async () => {
    const mock = createDatabase();

    await listMissionStepEvents(
      mock.database,
      "user-001",
      "mission-001",
      25
    );

    expect(mock.calls[0].values).toEqual([
      "user-001",
      "mission-001",
      25,
    ]);
  });

  it("refuse les identifiants invalides", async () => {
    const mock = createDatabase();

    await expect(
      listMissionStepEvents(mock.database, "", "mission-001")
    ).rejects.toThrow("Identifiant invalide.");

    await expect(
      listMissionStepEvents(mock.database, "user-001", " ")
    ).rejects.toThrow("Identifiant invalide.");

    expect(mock.database.prepare).not.toHaveBeenCalled();
  });

  it("refuse une limite hors plage", async () => {
    const mock = createDatabase();

    for (const limit of [0, -1, 101, 1.5]) {
      await expect(
        listMissionStepEvents(
          mock.database,
          "user-001",
          "mission-001",
          limit
        )
      ).rejects.toThrow("Limite d'historique invalide.");
    }

    expect(mock.database.prepare).not.toHaveBeenCalled();
  });
});
