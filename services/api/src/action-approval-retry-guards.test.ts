import { describe, expect, it, vi } from "vitest";
import {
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
  user_id: string;
};

async function hashPayload(payload: object): Promise<string> {
  const bytes = new TextEncoder().encode(
    JSON.stringify(payload)
  );

  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

function createDatabase(row: StoredRow) {
  let runCalls = 0;

  const database = {
    prepare(query: string) {
      let values: unknown[] = [];

      return {
        bind(...args: unknown[]) {
          values = args;
          return this;
        },

        async first<T>() {
          if (
            !query.includes("FROM action_approvals") ||
            values[0] !== "approval-001" ||
            values[1] !== row.user_id
          ) {
            return null;
          }

          return {
            tool_id: row.tool_id,
            action_payload: row.action_payload,
            status: row.status,
            retry_count: row.retry_count,
            payload_hash: row.payload_hash,
            expires_at: row.expires_at,
          } as T;
        },

        async run() {
          runCalls += 1;

          const allowed =
            row.user_id === values[1] &&
            row.tool_id === values[2] &&
            row.payload_hash === values[3] &&
            row.status === "consumed" &&
            row.retry_count === 0 &&
            row.expires_at > String(values[4]);

          if (allowed) {
            row.retry_count = 1;
          }

          return {
            meta: { changes: allowed ? 1 : 0 },
          };
        },
      };
    },
  };

  return {
    database: database as unknown as ApprovalDatabase,
    getRunCalls: () => runCalls,
  };
}

describe("ANGUS — Contrôles de sécurité des reprises", () => {
  const now = new Date("2026-12-14T10:00:00.000Z");

  const payload = {
    missionId: "mission-001",
    stepId: "step-001",
  };

  async function createRow(
    overrides: Partial<StoredRow> = {}
  ): Promise<StoredRow> {
    return {
      user_id: "user-001",
      tool_id: "mission.step.execute-ai",
      action_payload: JSON.stringify(payload),
      status: "consumed",
      retry_count: 0,
      payload_hash: await hashPayload(payload),
      expires_at: "2026-12-14T10:05:00.000Z",
      ...overrides,
    };
  }

  async function attempt(row: StoredRow) {
    const { database, getRunCalls } = createDatabase(row);
    const beforeRetry = vi.fn().mockResolvedValue(true);

    const result = await loadAndConsumeApprovedAction(
      database,
      {
        approvalId: "approval-001",
        userId: "user-001",
        beforeRetry,
      },
      now
    );

    return {
      result,
      beforeRetry,
      runCalls: getRunCalls(),
    };
  }

  it("refuse un outil autre que mission.step.execute-ai", async () => {
    const row = await createRow({
      tool_id: "calendar.create",
    });

    const test = await attempt(row);

    expect(test.result).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(test.beforeRetry).not.toHaveBeenCalled();
    expect(test.runCalls).toBe(0);
  });

  it("refuse un contenu dont le hash ne correspond plus", async () => {
    const row = await createRow({
      action_payload: JSON.stringify({
        missionId: "mission-modifiee",
        stepId: "step-001",
      }),
    });

    const test = await attempt(row);

    expect(test.result).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(test.beforeRetry).not.toHaveBeenCalled();
    expect(test.runCalls).toBe(0);
  });

  it("refuse une approbation expirée", async () => {
    const row = await createRow({
      expires_at: "2026-12-14T09:59:00.000Z",
    });

    const test = await attempt(row);

    expect(test.result).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(test.beforeRetry).not.toHaveBeenCalled();
    expect(test.runCalls).toBe(0);
  });

  it("refuse une approbation dont la reprise a déjà été utilisée", async () => {
    const row = await createRow({
      retry_count: 1,
    });

    const test = await attempt(row);

    expect(test.result).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(test.beforeRetry).not.toHaveBeenCalled();
    expect(test.runCalls).toBe(0);
  });

  it("refuse un autre utilisateur", async () => {
    const row = await createRow({
      user_id: "autre-utilisateur",
    });

    const test = await attempt(row);

    expect(test.result).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(test.beforeRetry).not.toHaveBeenCalled();
    expect(test.runCalls).toBe(0);
  });
});