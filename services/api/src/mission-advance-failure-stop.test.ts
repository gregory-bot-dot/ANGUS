
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  getMission: vi.fn(),
  executeMissionStepWithAI: vi.fn(),
  reserveReadyMissionSteps: vi.fn(),
  transitionMissionStep: vi.fn(),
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

vi.mock("./mission-step-store.js", () => ({
  reserveReadyMissionSteps: mocks.reserveReadyMissionSteps,
  transitionMissionStep: mocks.transitionMissionStep,
}));

vi.mock("./providers/ai-hub.js", () => ({
  AIHubProvider: mocks.AIHubProvider,
}));

import { handleMissionAdvanceRequest } from "./mission-advance-route.js";

const missionId = "mission-failure-stop-001";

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
  description: "Étape qui va échouer.",
  status: "ready",
  skillIds: [],
  toolIds: [],
  requiredPermissions: ["prepare"],
  dependsOn: [],
};

const secondStep = {
  id: "step-002",
  missionId,
  title: "Deuxième étape",
  description: "Étape indépendante qui ne doit pas démarrer.",
  status: "ready",
  skillIds: [],
  toolIds: [],
  requiredPermissions: ["prepare"],
  dependsOn: [],
};

const initialMission = {
  id: missionId,
  userId: identity.userId,
  title: "Mission avec erreur",
  objective: "Vérifier l'arrêt après un échec.",
  status: "planned",
  createdAt: "2026-12-16T07:00:00.000Z",
  updatedAt: "2026-12-16T07:00:00.000Z",
  steps: [firstStep, secondStep],
};

const failedMission = {
  ...initialMission,
  status: "failed",
  steps: [
    {
      ...firstStep,
      status: "failed",
      error: "Échec simulé du fournisseur IA.",
    },
    {
      ...secondStep,
      status: "completed",
      result: { content: "La tâche déjà lancée a terminé." },
    },
  ],
};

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

describe("ANGUS — Arrêt de l'orchestration après un échec", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue(context);

    mocks.getMission
      .mockResolvedValueOnce(initialMission)
      .mockResolvedValueOnce(failedMission);
    mocks.reserveReadyMissionSteps.mockResolvedValue({ status: "reserved" });
    mocks.transitionMissionStep.mockResolvedValue({ status: "updated" });

    mocks.AIHubProvider.mockImplementation(class {
      id = "ai-hub";
      model = "managed-by-ai-hub";
      generate = vi.fn();
    });

    mocks.executeMissionStepWithAI.mockImplementation(async (_database, input) => (
      input.stepId === "step-001"
        ? {
            status: "failed",
            missionId,
            stepId: input.stepId,
            error: "Échec simulé du fournisseur IA.",
          }
        : {
            status: "completed",
            missionId,
            stepId: input.stepId,
            result: {
              content: "La tâche déjà lancée a terminé.",
              provider: "groq",
              model: "test-model",
            },
          }
    ));
  });

  it("laisse terminer les étapes déjà réservées après un échec", async () => {
    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");
    expect(result.outcome).toBe("step_failed");

    expect(result.processedStepIds).toEqual([
      "step-001",
      "step-002",
    ]);

    expect(result.processedSteps).toHaveLength(2);
    expect(result.processedSteps[0].status).toBe("failed");
    expect(result.processedSteps[0].error).toBe(
      "Échec simulé du fournisseur IA."
    );
    expect(result.processedSteps[1].status).toBe("completed");

    expect(result.mission.status).toBe("failed");
    expect(result.mission.steps[1].status).toBe("completed");

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(2);
    const reservedCalls = mocks.executeMissionStepWithAI.mock.calls;
    expect(reservedCalls[0][1].reserved).toBe(true);
    expect(reservedCalls[0][1].verifyResult).toBe(false);
    expect(reservedCalls[1][1].reserved).toBe(true);
    expect(reservedCalls[1][1].verifyResult).toBe(true);
    expect(mocks.reserveReadyMissionSteps).toHaveBeenCalledWith(
      env.DB,
      {
        missionId,
        stepIds: ["step-001", "step-002"],
        userId: identity.userId,
      }
    );

    expect(mocks.getMission).toHaveBeenCalledTimes(2);
  });
});
