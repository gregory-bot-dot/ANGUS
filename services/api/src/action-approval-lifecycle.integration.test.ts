
import { env } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import {
  createActionApproval,
  decideActionApproval,
  type ApprovalDatabase,
} from "./action-approvals.js";
import { executeApprovedAction } from "./action-execution.js";
import { ActionHandlerRegistry } from "./action-handler-registry.js";

describe("ANGUS — Cycle réel des approbations D1", () => {
  it("crée, approuve, exécute une seule fois et bloque la seconde exécution", async () => {
    const database = env.DB as unknown as ApprovalDatabase;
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
    expect(handler).toHaveBeenCalledWith(
      payload,
      expect.objectContaining({ userId })
    );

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
