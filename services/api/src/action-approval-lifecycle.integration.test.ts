
import { env } from "cloudflare:test";
import {
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  createActionApproval,
  decideActionApproval,
  type ApprovalDatabase,
} from "./action-approvals.js";
import { executeApprovedAction } from "./action-execution.js";
import { ActionHandlerRegistry } from "./action-handler-registry.js";

describe("ANGUS — Cycle réel des approbations D1", () => {
  const database = env.DB as unknown as ApprovalDatabase;

  beforeAll(async () => {
    await env.DB.exec(`
      CREATE TABLE IF NOT EXISTS action_approvals (
        approval_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        tool_id TEXT NOT NULL,
        action_payload TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (
            status IN (
              'pending',
              'approved',
              'rejected',
              'consumed',
              'expired'
            )
          ),
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        approved_at TEXT,
        consumed_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_action_approvals_user
      ON action_approvals(user_id, status);

      CREATE INDEX IF NOT EXISTS idx_action_approvals_expiry
      ON action_approvals(status, expires_at);
    `);
  });

  it("crée, approuve, exécute une seule fois et bloque la seconde exécution", async () => {
    const userId = `integration-${crypto.randomUUID()}`;
    const payload = {
      message: "Action de test sans effet externe",
    };

    const handler = vi.fn(async () => ({
      completed: true,
    }));

    const registry = new ActionHandlerRegistry();

    registry.register({
      toolId: "test.lifecycle",
      requiredPermissions: ["modify"],
      handler,
    });

    const approval = await createActionApproval(database, {
      userId,
      toolId: "test.lifecycle",
      payload,
    });

    expect(approval.status).toBe("pending");

    const decision = await decideActionApproval(database, {
      approvalId: approval.approvalId,
      userId,
      decision: "approved",
    });

    expect(decision).toEqual({
      success: true,
      status: "approved",
    });

    const firstExecution = await executeApprovedAction(
      database,
      registry,
      {
        approvalId: approval.approvalId,
        userId,
        permissions: ["read", "modify"],
      }
    );

    expect(firstExecution).toEqual({
      success: true,
      status: "executed",
      result: { completed: true },
    });

    expect(handler).toHaveBeenCalledTimes(1);

    const secondExecution = await executeApprovedAction(
      database,
      registry,
      {
        approvalId: approval.approvalId,
        userId,
        permissions: ["read", "modify"],
      }
    );

    expect(secondExecution).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(handler).toHaveBeenCalledTimes(1);
  });
});
