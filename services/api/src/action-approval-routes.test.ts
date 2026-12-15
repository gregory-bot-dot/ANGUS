
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  createActionApproval: vi.fn(),
  decideActionApproval: vi.fn(),
}));

vi.mock("./auth.js", () => ({
  authenticateRequest: mocks.authenticateRequest,
}));

vi.mock("./context.js", () => ({
  buildAuthenticatedContext: mocks.buildAuthenticatedContext,
}));

vi.mock("./action-approvals.js", () => ({
  createActionApproval: mocks.createActionApproval,
  decideActionApproval: mocks.decideActionApproval,
}));

import { handleActionApprovalRequest } from "./action-approval-routes.js";

const identity = {
  userId: "user-verified",
  issuer: "firebase",
  authenticatedAt: "2026-12-13T10:00:00.000Z",
};

const env: any = {
  ANGUS_FIREBASE_PROJECT_ID: "angus-55e6d",
  DB: {} as never,
};

function createRequest(path: string, body: unknown) {
  return new Request(`https://angus.test${path}`, {
    method: "POST",
    headers: {
      Authorization: "Bearer test-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function configureMissionDatabase(mission: unknown) {
  const all = vi.fn().mockResolvedValue({
    results: mission
      ? [{ mission_data: JSON.stringify(mission) }]
      : [],
  });

  const bind = vi.fn().mockReturnValue({ all });
  const prepare = vi.fn().mockReturnValue({ bind });

  env.DB = { prepare } as never;

  return { prepare, bind, all };
}

function createApprovalMission(overrides: Record<string, unknown> = {}) {
  return {
    id: "mission-001",
    userId: "user-verified",
    status: "awaiting_approval",
    steps: [
      {
        id: "step-001",
        missionId: "mission-001",
        status: "awaiting_approval",
      },
    ],
    ...overrides,
  };
}

describe("ANGUS API — Routes d’approbation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    env.DB = {} as never;

    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["read", "modify"],
    });
    mocks.createActionApproval.mockResolvedValue({
      approvalId: "approval-001",
      status: "pending",
      expiresAt: "2026-12-13T10:05:00.000Z",
    });
    mocks.decideActionApproval.mockResolvedValue({
      success: true,
      status: "approved",
    });
  });

  it("refuse une requête non authentifiée", async () => {
    mocks.authenticateRequest.mockResolvedValue(null);

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "calendar.create",
        payload: { title: "Test" },
      }),
      env
    );

    expect(response?.status).toBe(401);
    expect(mocks.createActionApproval).not.toHaveBeenCalled();
  });

  it("refuse un utilisateur sans permission d’action", async () => {
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["read"],
    });

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "calendar.create",
        payload: { title: "Test" },
      }),
      env
    );

    expect(response?.status).toBe(403);
    expect(mocks.createActionApproval).not.toHaveBeenCalled();
  });

  it("utilise l’identité vérifiée et non un userId fourni par le navigateur", async () => {
    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        userId: "attacker-user",
        toolId: "calendar.create",
        payload: { title: "Test" },
      }),
      env
    );

    expect(response?.status).toBe(201);
    expect(mocks.createActionApproval).toHaveBeenCalledWith(
      env.DB,
      {
        userId: "user-verified",
        toolId: "calendar.create",
        payload: { title: "Test" },
      }
    );
  });

  it("refuse un identifiant d’outil invalide", async () => {
    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "outil interdit !",
        payload: { title: "Test" },
      }),
      env
    );

    expect(response?.status).toBe(400);
    expect(mocks.createActionApproval).not.toHaveBeenCalled();
  });

  it("autorise une demande pour une étape appartenant à la mission de l’utilisateur", async () => {
    configureMissionDatabase(createApprovalMission());

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "mission.step.execute-ai",
        payload: {
          missionId: "mission-001",
          stepId: "step-001",
        },
      }),
      env
    );

    expect(response?.status).toBe(201);
    expect(mocks.createActionApproval).toHaveBeenCalledWith(
      env.DB,
      {
        userId: "user-verified",
        toolId: "mission.step.execute-ai",
        payload: {
          missionId: "mission-001",
          stepId: "step-001",
        },
      }
    );
  });

  it("refuse une étape qui n’est pas en attente d’approbation", async () => {
    configureMissionDatabase(
      createApprovalMission({
        steps: [
          {
            id: "step-001",
            missionId: "mission-001",
            status: "ready",
          },
        ],
      })
    );

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "mission.step.execute-ai",
        payload: {
          missionId: "mission-001",
          stepId: "step-001",
        },
      }),
      env
    );

    expect(response?.status).toBe(409);
    expect(mocks.createActionApproval).not.toHaveBeenCalled();
  });

  it("refuse une mission qui n’appartient pas à l’utilisateur connecté", async () => {
    configureMissionDatabase(
      createApprovalMission({
        userId: "another-user",
      })
    );

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "mission.step.execute-ai",
        payload: {
          missionId: "mission-001",
          stepId: "step-001",
        },
      }),
      env
    );

    expect(response?.status).toBe(409);
    expect(mocks.createActionApproval).not.toHaveBeenCalled();
  });

  it("refuse une étape absente de la mission", async () => {
    configureMissionDatabase(createApprovalMission());

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "mission.step.execute-ai",
        payload: {
          missionId: "mission-001",
          stepId: "step-inconnu",
        },
      }),
      env
    );

    expect(response?.status).toBe(409);
    expect(mocks.createActionApproval).not.toHaveBeenCalled();
  });

  it("refuse une mission qui n’est plus en attente d’approbation", async () => {
    configureMissionDatabase(
      createApprovalMission({
        status: "planned",
      })
    );

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "mission.step.execute-ai",
        payload: {
          missionId: "mission-001",
          stepId: "step-001",
        },
      }),
      env
    );

    expect(response?.status).toBe(409);
    expect(mocks.createActionApproval).not.toHaveBeenCalled();
  });

  it("refuse une mission contenant plusieurs étapes avec le même identifiant", async () => {
    configureMissionDatabase(
      createApprovalMission({
        steps: [
          {
            id: "step-001",
            missionId: "mission-001",
            status: "awaiting_approval",
          },
          {
            id: "step-001",
            missionId: "mission-001",
            status: "awaiting_approval",
          },
        ],
      })
    );

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "mission.step.execute-ai",
        payload: {
          missionId: "mission-001",
          stepId: "step-001",
        },
      }),
      env
    );

    expect(response?.status).toBe(409);
    expect(mocks.createActionApproval).not.toHaveBeenCalled();
  });

  it("associe la décision à l’utilisateur authentifié", async () => {
    const response = await handleActionApprovalRequest(
      createRequest(
        "/api/v1/action-approvals/approval-001/decision",
        { decision: "approved" }
      ),
      env
    );

    expect(response?.status).toBe(200);
    expect(mocks.decideActionApproval).toHaveBeenCalledWith(
      env.DB,
      {
        approvalId: "approval-001",
        userId: "user-verified",
        decision: "approved",
      }
    );
  });

  it("refuse une décision invalide", async () => {
    const response = await handleActionApprovalRequest(
      createRequest(
        "/api/v1/action-approvals/approval-001/decision",
        { decision: "execute" }
      ),
      env
    );

    expect(response?.status).toBe(400);
    expect(mocks.decideActionApproval).not.toHaveBeenCalled();
  });

  it("refuse les méthodes autres que POST", async () => {
    const response = await handleActionApprovalRequest(
      new Request(
        "https://angus.test/api/v1/action-approvals",
        { method: "GET" }
      ),
      env
    );

    expect(response?.status).toBe(405);
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
  });
});
