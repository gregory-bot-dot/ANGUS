import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  getMission: vi.fn(),
  transitionMissionStep: vi.fn(),
}));

vi.mock("./auth.js", () => ({ authenticateRequest: mocks.authenticateRequest }));
vi.mock("./context.js", () => ({ buildAuthenticatedContext: mocks.buildAuthenticatedContext }));
vi.mock("./mission-store.js", () => ({ getMission: mocks.getMission }));
vi.mock("./mission-step-store.js", () => ({ transitionMissionStep: mocks.transitionMissionStep }));

import { handleMissionInputRequest } from "./mission-input-route.js";

const identity = {
  userId: "user-001",
  issuer: "firebase",
  authenticatedAt: "2026-12-22T10:00:00.000Z",
};
const mission = {
  id: "mission-001",
  userId: "user-001",
  title: "Mission test",
  objective: "Tester les précisions",
  status: "awaiting_input",
  createdAt: "2026-12-22T10:00:00.000Z",
  updatedAt: "2026-12-22T10:00:00.000Z",
  steps: [{
    id: "step-001",
    missionId: "mission-001",
    title: "Étape",
    description: "Demander des précisions",
    status: "needs_input",
    skillIds: [],
    toolIds: [],
    requiredPermissions: ["prepare"],
    dependsOn: [],
    questions: ["Quelles dates ?", "Quel budget ?"],
  }],
};
const env = {
  ANGUS_FIREBASE_PROJECT_ID: "angus-55e6d",
  DB: {} as never,
} as Parameters<typeof handleMissionInputRequest>[1];

function request(body: unknown, path = "/api/v1/missions/mission-001/steps/step-001/answer") {
  return new Request("https://angus.test" + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

describe("ANGUS — Réponses aux demandes de précisions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["read", "prepare"],
    });
    mocks.getMission.mockResolvedValue(mission);
    mocks.transitionMissionStep.mockResolvedValue({ status: "updated", stepStatus: "ready" });
  });

  it("enregistre les réponses de l'utilisateur authentifié", async () => {
    const response = await handleMissionInputRequest(
      request({ answers: { "0": "Du 10 au 17 juillet", "1": "1500 euros" } }),
      env
    );
    expect(response?.status).toBe(200);
    expect(mocks.transitionMissionStep).toHaveBeenCalledWith(
      env.DB,
      expect.objectContaining({
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-001",
        transition: "provide_input",
        answers: { "0": "Du 10 au 17 juillet", "1": "1500 euros" },
      })
    );
  });

  it("refuse les réponses incomplètes", async () => {
    const response = await handleMissionInputRequest(
      request({ answers: { "0": "Du 10 au 17 juillet" } }),
      env
    );
    expect(response?.status).toBe(409);
    expect(mocks.transitionMissionStep).not.toHaveBeenCalled();
  });

  it("refuse une mission qui appartient à un autre utilisateur", async () => {
    mocks.getMission.mockResolvedValue(null);
    const response = await handleMissionInputRequest(
      request({ answers: { "0": "Dates", "1": "Budget" } }),
      env
    );
    expect(response?.status).toBe(404);
    expect(mocks.transitionMissionStep).not.toHaveBeenCalled();
  });

  it("refuse une identité sans permission prepare", async () => {
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["read"],
    });
    const response = await handleMissionInputRequest(
      request({ answers: { "0": "Dates", "1": "Budget" } }),
      env
    );
    expect(response?.status).toBe(403);
    expect(mocks.getMission).not.toHaveBeenCalled();
  });
});
