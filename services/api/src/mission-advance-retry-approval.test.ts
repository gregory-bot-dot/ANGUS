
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

const identity = {
  userId: "user-retry",
  issuer: "firebase",
  authenticatedAt: "2026-12-16T08:00:00.000Z",
};

const context = {
  identity,
  permissions: ["read", "prepare"],
};

const mission = {
  id: "mission-retry",
  userId: "user-retry",
  title: "Mission avec reprise",
  objective: "Vérifier la protection des nouvelles tentatives.",
  status: "failed",
  createdAt: "2026-12-16T08:00:00.000Z",
  updatedAt: "2026-12-16T08:00:00.000Z",
  steps: [
    {
      id: "step-001",
      missionId: "mission-retry",
      title: "Étape en échec",
      description: "Cette étape doit attendre une approbation.",
      status: "failed",
      skillIds: [],
      toolIds: [],
      requiredPermissions: ["prepare"],
      dependsOn: [],
      error: "Échec précédent du fournisseur IA.",
    },
    {
      id: "step-002",
      missionId: "mission-retry",
      title: "Étape suivante",
      description: "Ne doit pas être exécutée.",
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
    "https://angus.test/api/v1/missions/mission-retry/advance",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer test-token",
      },
    }
  );
}

describe("ANGUS — Protection de la reprise après échec", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue(context);
    mocks.getMission.mockResolvedValue(mission);
  });

  it("exige une approbation avant toute nouvelle tentative", async () => {
    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");
    expect(result.outcome).toBe("retry_requires_approval");

    expect(result.nextAction).toEqual({
      action: "retry_requires_approval",
      stepId: "step-001",
    });

    expect(result.progress).toBeDefined();

    expect(mocks.getMission).toHaveBeenCalledTimes(1);

    expect(mocks.executeMissionStepWithAI).not.toHaveBeenCalled();
    expect(mocks.createAIProvider).not.toHaveBeenCalled();
    expect(mocks.createFallbackProvider).not.toHaveBeenCalled();
  });

  it("ne traite pas les étapes suivantes tant que la reprise est bloquée", async () => {
    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("retry_requires_approval");

    expect(mocks.executeMissionStepWithAI).not.toHaveBeenCalled();

    expect(
      mission.steps.find((step) => step.id === "step-002")?.status
    ).toBe("ready");
  });
});
