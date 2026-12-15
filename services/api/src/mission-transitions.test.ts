
import { describe, expect, it, vi } from "vitest";
import {
  transitionMission,
  type MissionTransitionDatabase,
} from "./mission-transitions.js";

function createDatabase(changes = [1, 1]) {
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
      };

      statements.push(statement);
      return statement;
    }),
    batch: vi.fn(async () =>
      changes.map((count) => ({
        meta: { changes: count },
      }))
    ),
  };

  return {
    database: database as unknown as MissionTransitionDatabase,
    statements,
    batch: database.batch,
  };
}

describe("ANGUS — Mission transitions", () => {
  it.each([
    ["pause", "planned", "paused", "paused"],
    ["pause", "running", "paused", "paused"],
    ["resume", "paused", "planned", "resumed"],
    ["cancel", "planned", "cancelled", "cancelled"],
    ["cancel", "paused", "cancelled", "cancelled"],
    ["cancel", "awaiting_approval", "cancelled", "cancelled"],
    ["cancel", "failed", "cancelled", "cancelled"],
  ] as const)(
    "applique %s de %s vers %s",
    async (transition, from, to, event) => {
      const mock = createDatabase();

      const result = await transitionMission(
        mock.database,
        {
          missionId: "mission-001",
          userId: "user-001",
          transition,
          expectedStatus: from,
        },
        new Date("2026-12-13T20:00:00.000Z")
      );

      expect(result).toEqual({
        status: "updated",
        toStatus: to,
      });

      expect(mock.batch).toHaveBeenCalledTimes(1);
      expect(mock.statements).toHaveLength(2);

      expect(mock.statements[0].query).toContain(
        "AND user_id = ?"
      );
      expect(mock.statements[0].query).toContain(
        "AND status = ?"
      );

      expect(mock.statements[1].query).toContain(
        "INSERT INTO mission_events"
      );

      expect(mock.statements[1].values).toContain(event);
      expect(mock.statements[1].values).toContain(from);
      expect(mock.statements[1].values).toContain(to);
    }
  );

  it("autorise la pause running uniquement sans étape active", async () => {
    const mock = createDatabase();

    const result = await transitionMission(
      mock.database,
      {
        missionId: "mission-001",
        userId: "user-001",
        transition: "pause",
        expectedStatus: "running",
      }
    );

    expect(result).toEqual({
      status: "updated",
      toStatus: "paused",
    });

    expect(mock.statements[0].query).toContain(
      "json_each(mission_data, '$.steps')"
    );

    expect(mock.statements[0].query).toContain(
      "json_extract(step.value, '$.status') = 'running'"
    );

    expect(mock.statements[0].values).toContain("running");
    expect(mock.batch).toHaveBeenCalledTimes(1);
  });

  it("refuse l'annulation d'une mission en cours", async () => {
    const mock = createDatabase();

    await expect(
      transitionMission(mock.database, {
        missionId: "mission-001",
        userId: "user-001",
        transition: "cancel",
        expectedStatus: "running",
      })
    ).rejects.toThrow("Transition de mission invalide.");

    expect(mock.batch).not.toHaveBeenCalled();
  });

  it("refuse une transition depuis un état non autorisé", async () => {
    const mock = createDatabase();

    await expect(
      transitionMission(mock.database, {
        missionId: "mission-001",
        userId: "user-001",
        transition: "pause",
        expectedStatus: "failed",
      })
    ).rejects.toThrow("Transition de mission invalide.");

    expect(mock.batch).not.toHaveBeenCalled();
  });

  it("refuse un identifiant utilisateur vide", async () => {
    const mock = createDatabase();

    await expect(
      transitionMission(mock.database, {
        missionId: "mission-001",
        userId: "",
        transition: "pause",
        expectedStatus: "planned",
      })
    ).rejects.toThrow("Contexte de transition invalide.");

    expect(mock.batch).not.toHaveBeenCalled();
  });

  it("signale une mission absente ou un état devenu obsolète", async () => {
    const mock = createDatabase([0, 0]);

    const result = await transitionMission(
      mock.database,
      {
        missionId: "mission-001",
        userId: "user-001",
        transition: "pause",
        expectedStatus: "planned",
      }
    );

    expect(result).toEqual({
      status: "not_found_or_conflict",
    });
  });

  it("vérifie que l'historique est écrit après la mise à jour", async () => {
    const mock = createDatabase([1, 1]);

    await transitionMission(mock.database, {
      missionId: "mission-001",
      userId: "user-001",
      transition: "pause",
      expectedStatus: "planned",
    });

    expect(mock.batch).toHaveBeenCalledTimes(1);
    expect(mock.batch.mock.calls[0][0]).toHaveLength(2);
  });
});
