
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  getMission: vi.fn(),
  executeMissionStepWithAI: vi.fn(),
  AIHubProvider: vi.fn(),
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

vi.mock("./providers/ai-hub.js", () => ({
  AIHubProvider: mocks.AIHubProvider,
}));

import { handleMissionAdvanceRequest } from "./mission-advance-route.js";

const identity = {
  userId: "user-verified",
  issuer: "firebase",
  authenticatedAt: "2026-12-16T07:00:00.000Z",
};

const context = {
  identity,
  permissions: ["read", "prepare"],
};

const missionId = "mission-approval-001";

const firstStep = {
  id: "step-001",
  missionId,
  title: "Analyser les besoins",
  description: "Analyser les besoins du projet.",
  status: "ready",
  skillIds: [],
  toolIds: [],
  requiredPermissions: ["prepare"],
  dependsOn: [],
};

const secondStep = {
  id: "step-002",
  missionId,
  title: "Appliquer les modifications",
  description: "Effectuer les modifications prévues.",
  status: "pending",
  skillIds: [],
  toolIds: [],
  requiredPermissions: ["modify"],
  dependsOn: ["step-001"],
};

function createMission(
  status: string,
  steps: Array<Record<string, unknown>>
) {
  return {
    id: missionId,
    userId: identity.userId,
    title: "Mission avec approbation",
    objective: "Analyser puis modifier un projet.",
    status,
    createdAt: "2026-12-16T07:00:00.000Z",
    updatedAt: "2026-12-16T07:00:00.000Z",
    steps,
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

describe("ANGUS — Arrêt de l'orchestration pour approbation", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue(context);

    mocks.AIHubProvider.mockImplementation(class {
      id = "ai-hub";
      model = "managed-by-ai-hub";
      generate = vi.fn();
    });

    mocks.executeMissionStepWithAI.mockResolvedValue({
      status: "completed",
      missionId,
      stepId: "step-001",
      result: {
        content: "Analyse terminée.",
        provider: "groq",
        model: "test-model",
      },
    });
  });

  it("arrête la mission après une étape terminée si la suivante attend une approbation", async () => {
    mocks.getMission
      .mockResolvedValueOnce(
        createMission("planned", [
          firstStep,
          secondStep,
        ])
      )
      .mockResolvedValueOnce(
        createMission("awaiting_approval", [
          {
            ...firstStep,
            status: "completed",
          },
          {
            ...secondStep,
            status: "awaiting_approval",
          },
        ])
      );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");
    expect(result.outcome).toBe("approval_required");

    expect(result.processedStepIds).toEqual([
      "step-001",
    ]);

    expect(result.processedSteps).toHaveLength(1);
    expect(result.processedSteps[0].stepId).toBe("step-001");
    expect(result.processedSteps[0].status).toBe("completed");

    expect(result.nextAction).toEqual({
      action: "approval_required",
      stepId: "step-002",
    });

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(1);

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledWith(
      env.DB,
      {
        missionId,
        stepId: "step-001",
        userId: identity.userId,
        permissions: ["read", "prepare"],
        agentId: "planner",
        preparationOnly: true,
        retry: false,
        verifyResult: true,
        searchWeb: expect.any(Function),
        enrichWebSources: expect.any(Function),
        loadDocumentaryReferences: expect.any(Function),
        loadAIHubServiceContext: expect.anything(),
      },
      expect.any(Object),
      null
    );

    expect(mocks.getMission).toHaveBeenCalledTimes(2);
  });
});
