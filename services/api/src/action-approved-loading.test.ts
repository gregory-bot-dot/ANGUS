
import { describe, expect, it, vi } from "vitest";
import {
  isConsumedApprovalProof,
  loadAndConsumeApprovedAction,
  type ApprovalDatabase,
} from "./action-approvals.js";

type StoredRow = {
  tool_id: unknown;
  action_payload: unknown;
  status: unknown;
  retry_count: unknown;
  payload_hash: unknown;
  expires_at: unknown;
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

  const payloadHash =
    "09edb5987fee57c4dd381585882339408c28d4def1a888e5e44576dba27234ad";

  const validRow = {
    tool_id: "calendar.create",
    action_payload: storedPayload,
    status: "approved",
    retry_count: 0,
    payload_hash: payloadHash,
    expires_at: "2026-12-13T11:00:00.000Z",
  };

  it("charge le contenu depuis D1 et consomme l'approbation", async () => {
    const { database, calls } = createLoadingDatabase({
      ...validRow,
    });

    const result = await loadAndConsumeApprovedAction(
      database,
      { approvalId: "approval-001", userId: "user-001" },
      now
    );

    expect(result).toMatchObject({
      success: true,
      status: "consumed",
      toolId: "calendar.create",
      payload: { title: "Réunion", day: "2026-12-14" },
      retry: false,
    });

    if (!result.success) {
      throw new Error("L'approbation aurait dû être consommée.");
    }

    expect(isConsumedApprovalProof(result.approvalProof)).toBe(true);

    expect(calls).toHaveLength(3);
    expect(calls[0].query).toContain("SELECT");
    expect(calls[0].query).toContain("retry_count");
    expect(calls[0].query).toContain("payload_hash");
    expect(calls[0].query).toContain("expires_at");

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
        ...validRow,
        expires_at: "2026-12-13T09:59:00.000Z",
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
      { ...validRow },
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
      ...validRow,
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
      ...validRow,
      action_payload: JSON.stringify(["invalide"]),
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
