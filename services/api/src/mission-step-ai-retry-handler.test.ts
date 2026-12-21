
import { describe, expect, it, vi } from "vitest";
import { ActionHandlerRegistry } from "./action-handler-registry.js";
import {
  registerMissionStepAIActionHandler,
} from "./mission-step-ai-action-handler.js";
import {
  executeMissionStepWithAI,
  type MissionStepAIExecutionDatabase,
} from "./mission-step-ai-executor.js";
import type { AIProvider } from "./providers/types.js";

vi.mock("./mission-step-ai-executor.js", () => ({
  executeMissionStepWithAI: vi.fn(),
}));

const database = {} as MissionStepAIExecutionDatabase;

const provider: AIProvider = {
  id: "groq",
  model: "test-model",
  generate: vi.fn(),
};

const context = {
  userId: "user-verified",
  permissions: ["read", "prepare", "modify"] as const,
};

describe("ANGUS — Action de reprise IA", () => {
  it("enregistre séparément l'exécution normale et la reprise", () => {
    const registry = new ActionHandlerRegistry();

    registerMissionStepAIActionHandler(
      registry,
      database,
      provider
    );

    expect(registry.has("mission.step.execute-ai")).toBe(true);
    expect(registry.has("mission.step.retry-ai")).toBe(true);
  });

  it("transmet le mode retry à l'exécuteur pour la nouvelle action", async () => {
    const registry = new ActionHandlerRegistry();

    registerMissionStepAIActionHandler(
      registry,
      database,
      provider
    );

    vi.mocked(executeMissionStepWithAI).mockResolvedValue({
      status: "completed",
      missionId: "mission-001",
      stepId: "step-001",
      result: {
        content: "Reprise réussie.",
        provider: "groq",
        model: "test-model",
      },
    });

    const result = await registry.execute(
      "mission.step.retry-ai",
      {
        missionId: "mission-001",
        stepId: "step-001",
      },
      context
    );

    expect(executeMissionStepWithAI).toHaveBeenCalledWith(
      database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-verified",
        permissions: context.permissions,
        retry: true,
        approvalConsumed: true,
      },
      provider,
      null
    );

    expect(result).toMatchObject({
      status: "completed",
      missionId: "mission-001",
      stepId: "step-001",
      result: {
        content: "Reprise réussie.",
      },
    });
  });

  it("ne transforme pas une exécution normale en reprise", async () => {
    const registry = new ActionHandlerRegistry();

    registerMissionStepAIActionHandler(
      registry,
      database,
      provider
    );

    vi.mocked(executeMissionStepWithAI).mockResolvedValue({
      status: "completed",
      missionId: "mission-001",
      stepId: "step-001",
      result: {
        content: "Exécution normale.",
        provider: "groq",
        model: "test-model",
      },
    });

    await registry.execute(
      "mission.step.execute-ai",
      {
        missionId: "mission-001",
        stepId: "step-001",
      },
      context
    );

    expect(executeMissionStepWithAI).toHaveBeenCalledWith(
      database,
      expect.objectContaining({
        retry: false,
        approvalConsumed: true,
      }),
      provider,
      null
    );
  });

  it("refuse une reprise sans permission modify", async () => {
    const registry = new ActionHandlerRegistry();

    registerMissionStepAIActionHandler(
      registry,
      database,
      provider
    );

    await expect(
      registry.execute(
        "mission.step.retry-ai",
        {
          missionId: "mission-001",
          stepId: "step-001",
        },
        {
          userId: "user-verified",
          permissions: ["read", "prepare"],
        }
      )
    ).rejects.toThrow("Permission insuffisante.");

    expect(executeMissionStepWithAI).not.toHaveBeenCalled();
  });

  it("conserve la reprise historique explicitement autorisée", async () => {
    const registry = new ActionHandlerRegistry();

    registerMissionStepAIActionHandler(
      registry,
      database,
      provider
    );

    vi.mocked(executeMissionStepWithAI).mockResolvedValue({
      status: "completed",
      missionId: "mission-001",
      stepId: "step-001",
      result: {
        content: "Reprise historique réussie.",
        provider: "groq",
        model: "test-model",
      },
    });

    await registry.execute(
      "mission.step.execute-ai",
      {
        missionId: "mission-001",
        stepId: "step-001",
      },
      {
        userId: "user-verified",
        permissions: ["read", "prepare", "modify"],
        retry: true,
      }
    );

    expect(executeMissionStepWithAI).toHaveBeenCalledWith(
      database,
      expect.objectContaining({
        retry: true,
        approvalConsumed: true,
      }),
      provider,
      null
    );
  });
});
