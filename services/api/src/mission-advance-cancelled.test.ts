import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  getMission: vi.fn(),
  executeMissionStepWithAI: vi.fn(),
  createAIProvider: vi.fn(),
  createFallbackProvider: vi.fn(),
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

vi.mock("./providers/factory.js", () => ({
  createAIProvider: mocks.createAIProvider,
  createFallbackProvider: mocks.createFallbackProvider,
}));

import { handleMissionAdvanceRequest } from "./mission-advance-route.js";

const missionId = "mission-cancelled-001";

const identity = {
  userId: "user-verified",
  issuer: "firebase",
  authenticatedAt: "2026-12-16T07:00:00.000Z",
};

const context = {
  identity,
  permissions: ["read", "prepare"],
};

const mission = {
  id: missionId,
  userId: identity.userId,
  title: "Mission annulée",
  objective: "Vérifier le blocage après annulation.",
  status: "cancelled",
  createdAt: "2026-12-16T07:00:00.000Z",
  updatedAt: "2026-12-16T07:00:00.000Z",
  steps: [
    {
      id: "step-001",
      missionId,
      title: "Étape qui ne doit pas démarrer",
      description: "Cette étape ne doit jamais être exécutée.",
      status: "ready",
      skillIds: [],
      toolIds: [],
      requiredPermissions: ["prepare"],
      dependsOn: [],
    },
  ],
};

const env = {
  ANGUS_FIREBASE_PROJECT_ID: "angus-55e6d",
  GROQ_API_KEY: "test-key",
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

describe("ANGUS — Protection des missions annulées", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue(context);
    mocks.getMission.mockResolvedValue(mission);
  });

  it("n'exécute aucune étape après l'annulation d'une mission", async () => {
    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");
    expect(result.outcome).toBe("cancelled");

    expect(result.nextAction).toEqual({
      action: "cancelled",
    });

    expect(result.processedSteps).toBeUndefined();
    expect(result.processedStepIds).toBeUndefined();

    expect(mocks.getMission).toHaveBeenCalledTimes(1);

    expect(mocks.executeMissionStepWithAI)
      .not.toHaveBeenCalled();

    expect(mocks.createAIProvider)
      .not.toHaveBeenCalled();

    expect(mocks.createFallbackProvider)
      .not.toHaveBeenCalled();
  });
});