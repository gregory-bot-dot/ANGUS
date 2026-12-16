
import { describe, expect, it, vi } from "vitest";
import {
  createActionApproval,
  decideActionApproval,
  consumeActionApproval,
  loadAndConsumeApprovedAction,
  type ApprovalDatabase,
} from "./action-approvals.js";

function createDatabase(
  changes: number[] = [1],
  approvalOverrides: Record<string, unknown> = {}
) {
  const calls: Array<{
    query: string;
    values: unknown[];
  }> = [];

  const approval = {
    tool_id: "calendar.create",
    action_payload: '{"title":"Test"}',
    status: "pending",
    expires_at: "2026-12-13T10:05:00.000Z",
    ...approvalOverrides,
  };

  const database: ApprovalDatabase = {
    prepare: vi.fn((query: string) => {
      let values: unknown[] = [];

      const statement = {
        bind(...args: unknown[]) {
          values = args;
          calls.push({ query, values });
          return statement;
        },

        async first<T>() {
          return approval as T;
        },

        async run() {
          return {
            meta: { changes: changes.shift() ?? 0 },
          };
        },
      };

      return statement;
    }),
  };

  return { database, calls };
}

describe("ANGUS — Action approvals", () => {
  const now = new Date("2026-12-13T10:00:00.000Z");

  it("crée une demande d'approbation en attente", async () => {
    const { database, calls } = createDatabase();

    const approval = await createActionApproval(
      database,
      {
        userId: "user-001",
        toolId: "calendar.create",
        payload: { title: "Test", day: "2026-12-14" },
      },
      now
    );

    expect(approval.status).toBe("pending");
    expect(approval.approvalId).toBeTruthy();
    expect(approval.expiresAt).toBe("2026-12-13T10:05:00.000Z");
    expect(calls).toHaveLength(1);
    expect(calls[0].query).toContain("INSERT INTO action_approvals");
    expect(calls[0].values[1]).toBe("user-001");
    expect(calls[0].values[2]).toBe("calendar.create");
    expect(calls[0].values[4]).toMatch(/^[a-f0-9]{64}$/);
  });

  it("produit la même empreinte pour deux objets équivalents", async () => {
    const first = createDatabase();
    const second = createDatabase();

    await createActionApproval(
      first.database,
      {
        userId: "user-001",
        toolId: "calendar.create",
        payload: { title: "Test", day: "2026-12-14" },
      },
      now
    );

    await createActionApproval(
      second.database,
      {
        userId: "user-001",
        toolId: "calendar.create",
        payload: { day: "2026-12-14", title: "Test" },
      },
      now
    );

    expect(first.calls[0].values[4]).toBe(
      second.calls[0].values[4]
    );
  });

  it("refuse un identifiant d'outil invalide", async () => {
    const { database, calls } = createDatabase();

    await expect(
      createActionApproval(
        database,
        {
          userId: "user-001",
          toolId: "Invalid Tool",
          payload: { title: "Test" },
        },
        now
      )
    ).rejects.toThrow("Identifiant d'outil invalide.");

    expect(calls).toHaveLength(0);
  });

  it("refuse un utilisateur sans identifiant", async () => {
    const { database, calls } = createDatabase();

    await expect(
      createActionApproval(
        database,
        {
          userId: " ",
          toolId: "calendar.create",
          payload: { title: "Test" },
        },
        now
      )
    ).rejects.toThrow("Identifiant utilisateur invalide.");

    expect(calls).toHaveLength(0);
  });

  it("refuse une action dont le contenu dépasse la limite", async () => {
    const { database, calls } = createDatabase();

    await expect(
      createActionApproval(
        database,
        {
          userId: "user-001",
          toolId: "calendar.create",
          payload: { content: "x".repeat(33 * 1024) },
        },
        now
      )
    ).rejects.toThrow("Le contenu de l'action est trop volumineux.");

    expect(calls).toHaveLength(0);
  });

  it("accepte une approbation valide", async () => {
    const { database, calls } = createDatabase([1]);

    const result = await decideActionApproval(
      database,
      {
        approvalId: "approval-001",
        userId: "user-001",
        decision: "approved",
      },
      now
    );

    expect(result).toEqual({
      success: true,
      status: "approved",
    });

    expect(calls).toHaveLength(2);
    expect(calls[0].query).toContain("SELECT tool_id");
    expect(calls[1].query).toContain("status = 'pending'");
    expect(calls[1].values).toContain("user-001");
  });

  it("accepte un refus valide", async () => {
    const { database, calls } = createDatabase([1]);

    const result = await decideActionApproval(
      database,
      {
        approvalId: "approval-002",
        userId: "user-001",
        decision: "rejected",
      },
      now
    );

    expect(result).toEqual({
      success: true,
      status: "rejected",
    });

    expect(calls).toHaveLength(2);
    expect(calls[1].query).toContain("status = 'rejected'");
  });

  it("refuse une demande expirée", async () => {
    const { database, calls } = createDatabase([1], {
      expires_at: "2026-12-13T09:00:00.000Z",
    });

    const result = await decideActionApproval(
      database,
      {
        approvalId: "approval-003",
        userId: "user-001",
        decision: "approved",
      },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "expired",
    });

    expect(calls).toHaveLength(2);
    expect(calls[1].query).toContain("status = 'expired'");
  });

  it("empêche une deuxième décision", async () => {
    const { database, calls } = createDatabase([1], {
      status: "approved",
    });

    const result = await decideActionApproval(
      database,
      {
        approvalId: "approval-004",
        userId: "user-001",
        decision: "approved",
      },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "already_decided",
    });

    expect(calls).toHaveLength(1);
  });

  it("refuse une demande sans identifiant utilisateur", async () => {
    const { database, calls } = createDatabase();

    const result = await decideActionApproval(
      database,
      {
        approvalId: "approval-005",
        userId: " ",
        decision: "approved",
      },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "not_found",
    });

    expect(calls).toHaveLength(0);
  });

  it("consomme une approbation valide une seule fois", async () => {
    const { database, calls } = createDatabase([0, 1]);

    const result = await consumeActionApproval(
      database,
      {
        approvalId: "approval-006",
        userId: "user-001",
        toolId: "calendar.create",
        payload: { title: "Test" },
      },
      now
    );

    expect(result).toEqual({
      success: true,
      status: "consumed",
    });

    expect(calls).toHaveLength(2);
    expect(calls[1].query).toContain("status = 'approved'");
    expect(calls[1].query).toContain("status = 'consumed'");
    expect(calls[1].query).toContain("payload_hash = ?");
    expect(calls[1].values).toContain("user-001");
    expect(calls[1].values).toContain("calendar.create");
  });

  it("refuse une approbation dont le contenu ne correspond pas", async () => {
    const { database, calls } = createDatabase([0, 0]);

    const result = await consumeActionApproval(
      database,
      {
        approvalId: "approval-007",
        userId: "user-001",
        toolId: "calendar.create",
        payload: { title: "Contenu modifié" },
      },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(calls).toHaveLength(2);
    expect(calls[1].query).toContain("payload_hash = ?");
  });

  it("refuse une approbation déjà consommée", async () => {
    const { database } = createDatabase([0, 0]);

    const result = await consumeActionApproval(
      database,
      {
        approvalId: "approval-008",
        userId: "user-001",
        toolId: "calendar.create",
        payload: { title: "Test" },
      },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "not_available",
    });
  });

  it("refuse une approbation expirée", async () => {
    const { database, calls } = createDatabase([1]);

    const result = await consumeActionApproval(
      database,
      {
        approvalId: "approval-009",
        userId: "user-001",
        toolId: "calendar.create",
        payload: { title: "Test" },
      },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "expired",
    });

    expect(calls).toHaveLength(1);
  });

  it("refuse un identifiant d'outil invalide à la consommation", async () => {
    const { database, calls } = createDatabase();

    const result = await consumeActionApproval(
      database,
      {
        approvalId: "approval-010",
        userId: "user-001",
        toolId: "Invalid Tool",
        payload: { title: "Test" },
      },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(calls).toHaveLength(0);
  });
});

function createRetryAiDatabase(missionStatus = "failed") {
  let approvalStatus = "pending";
  const payload = {
    missionId: "mission-001",
    stepId: "step-001",
  };

  const mission = {
    id: "mission-001",
    userId: "user-001",
    status: missionStatus,
    steps: [
      {
        id: "step-001",
        missionId: "mission-001",
        status: "failed",
        dependsOn: [],
      },
    ],
  };

  const calls: string[] = [];
  let batchCalls = 0;

  const database = {
    prepare(query: string) {
      let values: unknown[] = [];

      const statement = {
        bind(...args: unknown[]) {
          values = args;
          calls.push(query);
          return statement;
        },

        async first<T>() {
          if (query.includes("FROM missions")) {
            return {
              mission_data: JSON.stringify(mission),
            } as T;
          }

          if (query.includes("retry_count")) {
            return {
              tool_id: "mission.step.retry-ai",
              action_payload: JSON.stringify(payload),
              status: approvalStatus,
              retry_count: 0,
              payload_hash: "test-hash",
              expires_at: "2026-12-16T10:05:00.000Z",
            } as T;
          }

          return {
            tool_id: "mission.step.retry-ai",
            action_payload: JSON.stringify(payload),
            status: approvalStatus,
            expires_at: "2026-12-16T10:05:00.000Z",
          } as T;
        },

        async run() {
          if (
            query.includes("SET status = 'consumed'") &&
            approvalStatus === "approved"
          ) {
            approvalStatus = "consumed";
            return { meta: { changes: 1 } };
          }

          return { meta: { changes: 0 } };
        },
      };

      return statement;
    },

    async batch(statements: unknown[]) {
      batchCalls++;
      approvalStatus = "approved";
      return statements.map(() => ({
        meta: { changes: 1 },
      }));
    },
  };

  return {
    database: database as unknown as ApprovalDatabase,
    calls,
    getBatchCalls: () => batchCalls,
    getApprovalStatus: () => approvalStatus,
  };
}

describe("ANGUS — Approbation retry IA", () => {
  const now = new Date("2026-12-16T10:00:00.000Z");

  it("approuve une reprise uniquement si mission et étape sont en échec", async () => {
    const mock = createRetryAiDatabase();

    const result = await decideActionApproval(
      mock.database,
      {
        approvalId: "approval-retry-001",
        userId: "user-001",
        decision: "approved",
      },
      now
    );

    expect(result).toEqual({
      success: true,
      status: "approved",
    });

    expect(mock.getBatchCalls()).toBe(1);
    expect(mock.getApprovalStatus()).toBe("approved");
  });

  it("refuse une reprise si la mission n'est plus en échec", async () => {
    const mock = createRetryAiDatabase("running");

    const result = await decideActionApproval(
      mock.database,
      {
        approvalId: "approval-retry-002",
        userId: "user-001",
        decision: "approved",
      },
      now
    );

    expect(result).toEqual({
      success: false,
      reason: "already_decided",
    });

    expect(mock.getBatchCalls()).toBe(0);
    expect(mock.getApprovalStatus()).toBe("pending");
  });

  it("consomme une approbation retry-ai avec retry true une seule fois", async () => {
    const mock = createRetryAiDatabase();

    await decideActionApproval(
      mock.database,
      {
        approvalId: "approval-retry-003",
        userId: "user-001",
        decision: "approved",
      },
      now
    );

    const input = {
      approvalId: "approval-retry-003",
      userId: "user-001",
    };

    const first = await loadAndConsumeApprovedAction(
      mock.database,
      input,
      now
    );

    expect(first).toMatchObject({
      success: true,
      status: "consumed",
      toolId: "mission.step.retry-ai",
      retry: true,
    });

    const second = await loadAndConsumeApprovedAction(
      mock.database,
      input,
      now
    );

    expect(second).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(mock.getApprovalStatus()).toBe("consumed");
  });
});

