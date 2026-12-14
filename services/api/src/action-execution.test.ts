
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAndConsumeApprovedAction: vi.fn(),
}));

vi.mock("./action-approvals.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./action-approvals.js")>();

  return {
    ...actual,
    loadAndConsumeApprovedAction:
      mocks.loadAndConsumeApprovedAction,
  };
});

import { executeApprovedAction } from "./action-execution.js";
import { ActionHandlerRegistry } from "./action-handler-registry.js";

const database = {} as never;

describe("ANGUS — Action execution", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.loadAndConsumeApprovedAction.mockImplementation(
      async (_database, input) => {
        input.beforeConsume?.(
          "calendar.create",
          { title: "Réunion" }
        );

        return {
          success: true,
          status: "consumed",
          toolId: "calendar.create",
          payload: { title: "Réunion" },
          retry: false,
        };
      }
    );
  });

  it("exécute une action approuvée avec le contexte utilisateur", async () => {
    const registry = new ActionHandlerRegistry();
    const handler = vi.fn().mockResolvedValue({
      created: true,
    });

    registry.register({
      toolId: "calendar.create",
      requiredPermissions: ["modify"],
      handler,
    });

    const result = await executeApprovedAction(
      database,
      registry,
      {
        approvalId: "approval-001",
        userId: "user-001",
        permissions: ["read", "modify"],
      }
    );

    expect(result).toEqual({
      success: true,
      status: "executed",
      result: { created: true },
    });

    expect(mocks.loadAndConsumeApprovedAction).toHaveBeenCalledWith(
      database,
      expect.objectContaining({
        approvalId: "approval-001",
        userId: "user-001",
        beforeConsume: expect.any(Function),
        beforeRetry: expect.any(Function),
      })
    );

    expect(handler).toHaveBeenCalledWith(
      { title: "Réunion" },
      {
        userId: "user-001",
        permissions: ["read", "modify"],
        retry: false,
      }
    );
  });

  it("transmet le droit de reprise uniquement lorsqu'il est validé", async () => {
    mocks.loadAndConsumeApprovedAction.mockResolvedValue({
      success: true,
      status: "consumed",
      toolId: "mission.step.execute-ai",
      payload: {
        missionId: "mission-001",
        stepId: "step-001",
      },
      retry: true,
    });

    const registry = new ActionHandlerRegistry();
    const handler = vi.fn().mockResolvedValue({
      status: "completed",
    });

    registry.register({
      toolId: "mission.step.execute-ai",
      requiredPermissions: ["modify"],
      handler,
    });

    await executeApprovedAction(
      database,
      registry,
      {
        approvalId: "approval-retry",
        userId: "user-001",
        permissions: ["read", "modify"],
      }
    );

    expect(handler).toHaveBeenCalledWith(
      {
        missionId: "mission-001",
        stepId: "step-001",
      },
      {
        userId: "user-001",
        permissions: ["read", "modify"],
        retry: true,
      }
    );
  });

  it("ne lance rien si l'approbation est indisponible", async () => {
    mocks.loadAndConsumeApprovedAction.mockResolvedValue({
      success: false,
      reason: "not_available",
    });

    const registry = new ActionHandlerRegistry();
    const handler = vi.fn();

    registry.register({
      toolId: "calendar.create",
      requiredPermissions: ["modify"],
      handler,
    });

    const result = await executeApprovedAction(
      database,
      registry,
      {
        approvalId: "approval-002",
        userId: "user-001",
        permissions: ["modify"],
      }
    );

    expect(result).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(handler).not.toHaveBeenCalled();
  });

  it("ne lance rien si l'approbation a expiré", async () => {
    mocks.loadAndConsumeApprovedAction.mockResolvedValue({
      success: false,
      reason: "expired",
    });

    const registry = new ActionHandlerRegistry();
    const handler = vi.fn();

    registry.register({
      toolId: "calendar.create",
      requiredPermissions: ["modify"],
      handler,
    });

    const result = await executeApprovedAction(
      database,
      registry,
      {
        approvalId: "approval-003",
        userId: "user-001",
        permissions: ["modify"],
      }
    );

    expect(result).toEqual({
      success: false,
      reason: "expired",
    });

    expect(handler).not.toHaveBeenCalled();
  });

  it("refuse un contexte invalide avant toute consommation", async () => {
    const registry = new ActionHandlerRegistry();

    await expect(
      executeApprovedAction(database, registry, {
        approvalId: "",
        userId: "user-001",
        permissions: ["modify"],
      })
    ).rejects.toThrow("Contexte d'exécution invalide.");

    expect(mocks.loadAndConsumeApprovedAction).not.toHaveBeenCalled();
  });

  it("refuse une action sans gestionnaire enregistré", async () => {
    const registry = new ActionHandlerRegistry();

    await expect(
      executeApprovedAction(database, registry, {
        approvalId: "approval-004",
        userId: "user-001",
        permissions: ["modify"],
      })
    ).rejects.toThrow("Action inconnue ou non autorisée.");
  });

  it("ne lance pas le gestionnaire sans permission suffisante", async () => {
    const registry = new ActionHandlerRegistry();
    const handler = vi.fn();

    registry.register({
      toolId: "calendar.create",
      requiredPermissions: ["modify"],
      handler,
    });

    await expect(
      executeApprovedAction(database, registry, {
        approvalId: "approval-005",
        userId: "user-001",
        permissions: ["read"],
      })
    ).rejects.toThrow("Permission insuffisante.");

    expect(handler).not.toHaveBeenCalled();
  });

  it("propage une erreur du gestionnaire après consommation", async () => {
    const registry = new ActionHandlerRegistry();
    const handler = vi.fn().mockRejectedValue(
      new Error("Échec du gestionnaire")
    );

    registry.register({
      toolId: "calendar.create",
      requiredPermissions: ["modify"],
      handler,
    });

    await expect(
      executeApprovedAction(database, registry, {
        approvalId: "approval-006",
        userId: "user-001",
        permissions: ["modify"],
      })
    ).rejects.toThrow("Échec du gestionnaire");

    expect(mocks.loadAndConsumeApprovedAction).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
