
import { describe, expect, it, vi } from "vitest";
import {
  loadAndConsumeApprovedAction,
  type ApprovalDatabase,
} from "./action-approvals.js";

type StoredRow = {
  tool_id: unknown;
  action_payload: unknown;
  status: unknown;
} | null;

type Statement = {
  bind(...args: unknown[]): Statement;
  run(): Promise<{ meta: { changes: number } }>;
  first<T>(): Promise<T | null>;
};

function createLoadingDatabase(
  row: StoredRow,
  changes: number[] = [0, 1]
) {
  const calls: Array<{ query: string; values: unknown[] }> = [];

  const database: ApprovalDatabase = {
    prepare: vi.fn((query: string) => {
      let values: unknown[] = [];

      const statement: Statement = {
        bind(...args: unknown[]) {
          values = args;
          calls.push({ query, values });
          return statement;
        },
        async run() {
          return { meta: { changes: changes.shift() ?? 0 } };
        },
        async first<T>() {
          return row as T | null;
        },
      };

      return statement;
    }),
  };

  return { database, calls };
}

describe("ANGUS — Chargement des actions approuvées", () => {
  const now = new Date("2026-12-13T10:00:00.000Z");
  const storedPayload = JSON.stringify({
    title: "Réunion",
    day: "2026-12-14",
  });

  it("charge le contenu depuis D1 et consomme l'approbation", async () => {
    const { database, calls } = createLoadingDatabase({
      tool_id: "calendar.create",
      action_payload: storedPayload,
      status: "approved",
    });

    const result = await loadAndConsumeApprovedAction(
      database,
      { approvalId: "approval-001", userId: "user-001" },
      now
    );

    expect(result).toEqual({
      success: true,
      status: "consumed",
      toolId: "calendar.create",
      payload: { title: "Réunion", day: "2026-12-14" },
    });
    expect(calls).toHaveLength(3);
    expect(calls[0].query).toContain(
      "SELECT tool_id, action_payload, status"
    );
    expect(calls[0].values).toEqual([
      "approval-001",
      "user-001",
    ]);
    expect(calls[2].query).toContain(
      "SET status = 'consumed'"
    );
  });

  it("isole les actions par utilisateur", async () => {
    const { database, calls } = createLoadingDatabase(null);

    const result = await loadAndConsumeApprovedAction(
      database,
      { approvalId: "approval-001", userId: "intruder" },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "not_available",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].values).toEqual([
      "approval-001",
      "intruder",
    ]);
  });

  it("refuse une approbation expirée", async () => {
    const { database, calls } = createLoadingDatabase(
      {
        tool_id: "calendar.create",
        action_payload: storedPayload,
        status: "approved",
      },
      [1]
    );

    const result = await loadAndConsumeApprovedAction(
      database,
      { approvalId: "approval-001", userId: "user-001" },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "expired",
    });
    expect(calls).toHaveLength(2);
  });

  it("empêche une deuxième consommation", async () => {
    const { database, calls } = createLoadingDatabase(
      {
        tool_id: "calendar.create",
        action_payload: storedPayload,
        status: "approved",
      },
      [0, 0]
    );

    const result = await loadAndConsumeApprovedAction(
      database,
      { approvalId: "approval-001", userId: "user-001" },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "not_available",
    });
    expect(calls).toHaveLength(3);
  });

  it("ignore une approbation déjà consommée", async () => {
    const { database, calls } = createLoadingDatabase({
      tool_id: "calendar.create",
      action_payload: storedPayload,
      status: "consumed",
    });

    const result = await loadAndConsumeApprovedAction(
      database,
      { approvalId: "approval-001", userId: "user-001" },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "not_available",
    });
    expect(calls).toHaveLength(1);
  });

  it("refuse un contenu stocké qui n'est pas un objet JSON", async () => {
    const { database, calls } = createLoadingDatabase({
      tool_id: "calendar.create",
      action_payload: JSON.stringify(["invalide"]),
      status: "approved",
    });

    const result = await loadAndConsumeApprovedAction(
      database,
      { approvalId: "approval-001", userId: "user-001" },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "not_available",
    });
    expect(calls).toHaveLength(1);
  });
});
