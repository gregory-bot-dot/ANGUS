
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  getMission: vi.fn(),
  executeMissionStepWithAI: vi.fn(),
  reserveReadyMissionSteps: vi.fn(),
  transitionMissionStep: vi.fn(),
  createUserAIProviders: vi.fn(),
}));

vi.mock("./auth.js", () => ({
  authenticateRequest: mocks.authenticateRequest,
}));

vi.mock("./context.js", () => ({
  buildAuthenticatedContext: mocks.buildAuthenticatedContext,
}));

vi.mock("./mission-store.js", () => ({
  getMission: mocks.getMission,
}));

vi.mock("./mission-step-ai-executor.js", () => ({
  executeMissionStepWithAI: mocks.executeMissionStepWithAI,
}));

vi.mock("./mission-step-store.js", () => ({
  reserveReadyMissionSteps: mocks.reserveReadyMissionSteps,
  transitionMissionStep: mocks.transitionMissionStep,
}));

vi.mock("./provider-registry.js", () => ({
  createUserAIProviders: mocks.createUserAIProviders,
}));

import { handleMissionAdvanceRequest } from "./mission-advance-route.js";

const missionId = "mission-step-limit-001";

const identity = {
  userId: "user-verified",
  issuer: "firebase",
  authenticatedAt: "2026-12-16T07:00:00.000Z",
};

const context = {
  identity,
  permissions: ["read", "prepare"],
};

const steps = Array.from({ length: 6 }, (_, index) => ({
  id: `step-${String(index + 1).padStart(3, "0")}`,
  missionId,
  title: `Étape ${index + 1}`,
  description: `Description de l'étape ${index + 1}.`,
  status: "ready",
  skillIds: [],
  toolIds: [],
  requiredPermissions: ["prepare"],
  dependsOn: [],
}));

function createMission(completedCount: number) {
  return {
    id: missionId,
    userId: identity.userId,
    title: "Mission longue",
    objective: "Vérifier la limite de cinq étapes.",
    status: "planned",
    createdAt: "2026-12-16T07:00:00.000Z",
    updatedAt: "2026-12-16T07:00:00.000Z",
    steps: steps.map((step, index) => ({
      ...step,
      status: index < completedCount ? "completed" : "ready",
    })),
  };
}

const env = {
  ANGUS_FIREBASE_PROJECT_ID: "angus-55e6d",
  AI_PROVIDER_ENCRYPTION_KEY: "test-encryption-key",
  DB: {} as never,
} as Parameters<typeof handleMissionAdvanceRequest>[1];

function createRequest() {
  return new Request(
    `https://angus.test/api/v1/missions/${missionId}/advance`,
    {
      method: "POST",
      headers: {
        Authorization: "Bearer test-token",
      },
    }
  );
}

describe("ANGUS — Limite d'exécution des missions", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue(context);

    mocks.getMission
      .mockResolvedValueOnce(createMission(0))
      .mockResolvedValueOnce(createMission(5));
    mocks.reserveReadyMissionSteps.mockResolvedValue({ status: "reserved" });
    mocks.transitionMissionStep.mockResolvedValue({ status: "updated" });

    mocks.createUserAIProviders.mockResolvedValue({
      primary: {
        id: "groq",
        model: "test-model",
        generate: vi.fn(),
      },
      fallback: null,
    });

    mocks.executeMissionStepWithAI.mockImplementation(
      async (_database, input) => ({
        status: "completed",
        missionId,
        stepId: input.stepId,
        result: {
          content: `Résultat de ${input.stepId}.`,
          provider: "groq",
          model: "test-model",
        },
      })
    );
  });

  it("limite un appel à cinq étapes et laisse la suivante prête", async () => {
    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");
    expect(result.outcome).toBe("step_limit_reached");

    expect(result.executionLimit).toBe(5);

    expect(result.processedStepIds).toEqual([
      "step-001",
      "step-002",
      "step-003",
      "step-004",
      "step-005",
    ]);

    expect(result.processedStepIds).not.toContain("step-006");

    expect(result.processedSteps).toHaveLength(5);

    expect(result.nextAction).toEqual({
      action: "execute",
      stepId: "step-006",
    });

    expect(result.mission.steps[5].status).toBe("ready");

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(5);
    expect(mocks.getMission).toHaveBeenCalledTimes(2);
    expect(mocks.reserveReadyMissionSteps).toHaveBeenCalledWith(
      env.DB,
      {
        missionId,
        stepIds: ["step-001", "step-002", "step-003", "step-004", "step-005"],
        userId: identity.userId,
      }
    );
    for (const call of mocks.executeMissionStepWithAI.mock.calls) {
      expect(call[1].reserved).toBe(true);
    }
  });
});
