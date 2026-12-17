
import { describe, expect, it, vi } from "vitest";
import { ActionHandlerRegistry } from "./action-handler-registry.js";
import {
  registerMissionActionHandlers,
} from "./mission-action-handlers.js";
import type {
  MissionTransitionDatabase,
} from "./mission-transitions.js";

function createDatabase() {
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
    batch: vi.fn(async () => [
      { meta: { changes: 1 } },
      { meta: { changes: 1 } },
    ]),
  };

  return {
    database: database as unknown as MissionTransitionDatabase,
    statements,
    batch: database.batch,
  };
}

describe("ANGUS — Mission action handlers", () => {
  it("enregistre les trois actions de mission", () => {
    const mock = createDatabase();
    const registry = new ActionHandlerRegistry();

    registerMissionActionHandlers(registry, mock.database);

    expect(registry.has("mission.pause")).toBe(true);
    expect(registry.has("mission.resume")).toBe(true);
    expect(registry.has("mission.cancel")).toBe(true);
    expect(registry.size).toBe(3);
  });

  it("refuse une action sans permission modify", async () => {
    const mock = createDatabase();
    const registry = new ActionHandlerRegistry();

    registerMissionActionHandlers(registry, mock.database);

    await expect(
      registry.execute(
        "mission.pause",
        {
          missionId: "mission-001",
          expectedStatus: "planned",
        },
        {
          userId: "user-001",
          permissions: ["read", "prepare"],
        }
      )
    ).rejects.toThrow("Permission insuffisante.");

    expect(mock.batch).not.toHaveBeenCalled();
  });

  it.each([
    ["mission.pause", "planned", "paused"],
    ["mission.resume", "paused", "planned"],
    ["mission.cancel", "planned", "cancelled"],
    ["mission.cancel", "paused", "cancelled"],
    ["mission.cancel", "awaiting_approval", "cancelled"],
    ["mission.cancel", "failed", "cancelled"],
    ["mission.pause", "running", "paused"],
  ] as const)(
    "exécute %s avec l'état attendu %s",
    async (toolId, expectedStatus, toStatus) => {
      const mock = createDatabase();
      const registry = new ActionHandlerRegistry();

      registerMissionActionHandlers(registry, mock.database);

      const result = await registry.execute(
        toolId,
        {
          missionId: "mission-001",
          expectedStatus,
        },
        {
          userId: "user-001",
          permissions: ["read", "modify"],
        }
      );

      expect(result).toEqual({
        status: "updated",
        missionId: "mission-001",
        toStatus,
      });

      expect(mock.batch).toHaveBeenCalledTimes(1);
      expect(mock.statements[0].values).toContain("user-001");
      expect(mock.statements[0].values).toContain("mission-001");
    }
  );

  it("refuse un identifiant de mission invalide", async () => {
    const mock = createDatabase();
    const registry = new ActionHandlerRegistry();

    registerMissionActionHandlers(registry, mock.database);

    await expect(
      registry.execute(
        "mission.pause",
        {
          missionId: "",
          expectedStatus: "planned",
        },
        {
          userId: "user-001",
          permissions: ["modify"],
        }
      )
    ).rejects.toThrow("Identifiant de mission invalide.");

    expect(mock.batch).not.toHaveBeenCalled();
  });

  it("refuse un état attendu incompatible avec l'action", async () => {
    const mock = createDatabase();
    const registry = new ActionHandlerRegistry();

    registerMissionActionHandlers(registry, mock.database);

    await expect(
      registry.execute(
        "mission.pause",
        {
          missionId: "mission-001",
          expectedStatus: "paused",
        },
        {
          userId: "user-001",
          permissions: ["modify"],
        }
      )
    ).rejects.toThrow("État attendu de mission invalide.");

    expect(mock.batch).not.toHaveBeenCalled();
  });
});
