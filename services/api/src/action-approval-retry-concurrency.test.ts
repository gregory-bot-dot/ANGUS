import { describe, expect, it } from "vitest";
import {
  createActionApproval,
  loadAndConsumeApprovedAction,
  type ApprovalDatabase,
} from "./action-approvals.js";

interface ApprovalRow {
  approval_id: string;
  user_id: string;
  tool_id: string;
  action_payload: string;
  payload_hash: string;
  status: string;
  retry_count: number;
  expires_at: string;
}

class FakeStatement {
  private values: unknown[] = [];

  constructor(
    private readonly database: FakeDatabase,
    private readonly query: string
  ) {}

  bind(...values: unknown[]): this {
    this.values = values;
    return this;
  }

  async run() {
    return this.database.run(this.query, this.values);
  }

  async first<T>(): Promise<T | null> {
    return this.database.first<T>(this.query, this.values);
  }
}

class FakeDatabase {
  approvals = new Map<string, ApprovalRow>();

  prepare(query: string): FakeStatement {
    return new FakeStatement(this, query);
  }

  async run(query: string, values: unknown[]) {
    if (query.includes("INSERT INTO action_approvals")) {
      const row: ApprovalRow = {
        approval_id: String(values[0]),
        user_id: String(values[1]),
        tool_id: String(values[2]),
        action_payload: String(values[3]),
        payload_hash: String(values[4]),
        status: "pending",
        retry_count: 0,
        expires_at: String(values[6]),
      };

      this.approvals.set(row.approval_id, row);

      return { meta: { changes: 1 } };
    }

    if (query.includes("SET retry_count = 1")) {
      const row = this.approvals.get(String(values[0]));

      const allowed =
        row !== undefined &&
        row.user_id === String(values[1]) &&
        row.tool_id === String(values[2]) &&
        row.payload_hash === String(values[3]) &&
        row.status === "consumed" &&
        row.retry_count === 0 &&
        row.expires_at > String(values[4]);

      if (!allowed || !row) {
        return { meta: { changes: 0 } };
      }

      row.retry_count = 1;

      return { meta: { changes: 1 } };
    }

    throw new Error("Requête SQL non simulée : " + query);
  }

  async first<T>(
    query: string,
    values: unknown[]
  ): Promise<T | null> {
    if (query.includes("FROM action_approvals")) {
      const row = this.approvals.get(String(values[0]));

      if (!row || row.user_id !== String(values[1])) {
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
    }

    throw new Error("Lecture SQL non simulée : " + query);
  }
}

describe("ANGUS — Sécurité des reprises simultanées", () => {
  it("n'autorise qu'une seule reprise lorsque deux demandes arrivent ensemble", async () => {
    const database = new FakeDatabase();
    const now = new Date("2026-12-14T10:00:00.000Z");

    const approval = await createActionApproval(
      database as unknown as ApprovalDatabase,
      {
        userId: "user-concurrency",
        toolId: "mission.step.execute-ai",
        payload: {
          missionId: "mission-concurrency",
          stepId: "step-concurrency",
        },
      },
      now
    );

    const stored = database.approvals.get(approval.approvalId)!;
    stored.status = "consumed";

    let arrivals = 0;
    let release!: () => void;

    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const beforeRetry = async () => {
      arrivals += 1;

      if (arrivals === 2) {
        release();
      }

      await gate;
      return true;
    };

    const input = {
      approvalId: approval.approvalId,
      userId: "user-concurrency",
      beforeRetry,
    };

    const results = await Promise.all([
      loadAndConsumeApprovedAction(
        database as unknown as ApprovalDatabase,
        input,
        now
      ),
      loadAndConsumeApprovedAction(
        database as unknown as ApprovalDatabase,
        input,
        now
      ),
    ]);

    expect(arrivals).toBe(2);

    expect(
      results.filter(
        (result) => result.success && result.retry
      )
    ).toHaveLength(1);

    expect(
      results.filter(
        (result) =>
          !result.success &&
          result.reason === "not_available"
      )
    ).toHaveLength(1);

    expect(stored.retry_count).toBe(1);
  });
});