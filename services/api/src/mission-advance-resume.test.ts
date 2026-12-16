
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

const missionId = "mission-resume-001";

const identity = {
  userId: "user-verified",
  issuer: "firebase",
  authenticatedAt: "2026-12-16T07:00:00.000Z",
};

const context = {
  identity,
  permissions: ["read", "prepare"],
};

const firstStep = {
  id: "step-001",
  missionId,
  title: "Première étape",
  description: "Étape déjà terminée avant la pause.",
  status: "completed",
  skillIds: [],
  toolIds: [],
  requiredPermissions: ["prepare"],
  dependsOn: [],
  result: {
    content: "Première étape terminée.",
  },
};

const secondStep = {
  id: "step-002",
  missionId,
  title: "Deuxième étape",
  description: "Étape à exécuter après la reprise.",
  status: "ready",
  skillIds: [],
  toolIds: [],
  requiredPermissions: ["prepare"],
  dependsOn: ["step-001"],
};

const resumedMission = {
  id: missionId,
  userId: identity.userId,
  title: "Mission reprise",
  objective: "Reprendre sans rejouer les étapes terminées.",
  status: "planned",
  createdAt: "2026-12-16T07:00:00.000Z",
  updatedAt: "2026-12-16T07:10:00.000Z",
  steps: [firstStep, secondStep],
};

const completedMission = {
  ...resumedMission,
  status: "completed",
  steps: [
    firstStep,
    {
      ...secondStep,
      status: "completed",
      result: {
        content: "Deuxième étape terminée.",
      },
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

describe("ANGUS — Reprise sans répétition des étapes", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue(context);

    mocks.getMission
      .mockResolvedValueOnce(resumedMission)
      .mockResolvedValueOnce(completedMission);

    mocks.createAIProvider.mockReturnValue({
      id: "groq",
      model: "test-model",
      generate: vi.fn(),
    });

    mocks.createFallbackProvider.mockReturnValue(null);

    mocks.executeMissionStepWithAI.mockResolvedValue({
      status: "completed",
      missionId,
      stepId: "step-002",
      result: {
        content: "Deuxième étape terminée.",
        provider: "groq",
        model: "test-model",
      },
    });
  });

  it("reprend à la première étape non terminée sans rejouer les précédentes", async () => {
    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");
    expect(result.outcome).toBe("mission_completed");

    expect(result.processedStepIds).toEqual([
      "step-002",
    ]);

    expect(result.processedStepIds).not.toContain(
      "step-001"
    );

    expect(mocks.executeMissionStepWithAI)
      .toHaveBeenCalledTimes(1);

    expect(mocks.executeMissionStepWithAI)
      .toHaveBeenCalledWith(
        env.DB,
        expect.objectContaining({
          missionId,
          stepId: "step-002",
          userId: identity.userId,
          preparationOnly: true,
        }),
        expect.anything(),
        null
      );

    expect(mocks.getMission).toHaveBeenCalledTimes(2);
  });
});
