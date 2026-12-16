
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

function configureApprovalListDatabase(rows: unknown[] = []) {
  const all = vi.fn().mockResolvedValue({
    results: rows,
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

describe("ANGUS API - Routes d'approbation", () => {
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

  it("refuse une requete non authentifiee", async () => {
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

  it("refuse un utilisateur sans permission d'action", async () => {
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

    it("utilise l'identite verifiee et non un userId fourni par le navigateur", async () => {
    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        userId: "attacker-user",
        toolId: "mission.pause",
        payload: {
          missionId: "mission-001",
          expectedStatus: "running",
        },
      }),
      env
    );

    expect(response?.status).toBe(201);
    expect(mocks.createActionApproval).toHaveBeenCalledWith(
      env.DB,
      {
        userId: "user-verified",
        toolId: "mission.pause",
        payload: {
          missionId: "mission-001",
          expectedStatus: "running",
        },
      }
    );
  });

  it("refuse un identifiant d'outil invalide", async () => {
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
  it("refuse un outil absent du catalogue", async () => {
    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "calendar.create",
        payload: { title: "Test" },
      }),
      env
    );

    expect(response?.status).toBe(400);
    expect(mocks.createActionApproval).not.toHaveBeenCalled();
  });

  it("refuse les parametres qui ne correspondent pas au schema de l'outil", async () => {
    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "mission.pause",
        payload: {
          missionId: "mission-001",
          expectedStatus: "running",
          adminOverride: true,
        },
      }),
      env
    );

    expect(response?.status).toBe(400);
    expect(mocks.createActionApproval).not.toHaveBeenCalled();
  });
  it("autorise une demande pour une etape appartenant a la mission de l'utilisateur", async () => {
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

  it("refuse une etape qui n'est pas en attente d'approbation", async () => {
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

  it("refuse une mission qui n'appartient pas a l'utilisateur connecte", async () => {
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

  it("refuse une etape absente de la mission", async () => {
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

  it("refuse une mission qui n'est plus en attente d'approbation", async () => {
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

  it("refuse une mission contenant plusieurs etapes avec le meme identifiant", async () => {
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

  it("associe la decision a l'utilisateur authentifie", async () => {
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

  it("refuse une decision invalide", async () => {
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

  it("liste les approbations de l'utilisateur connecte sans exposer le payload", async () => {
    const database = configureApprovalListDatabase([
      {
        approval_id: "approval-001",
        tool_id: "calendar.create",
        status: "approved",
        created_at: "2026-12-15T10:00:00.000Z",
        expires_at: "2026-12-15T10:05:00.000Z",
        approved_at: "2026-12-15T10:01:00.000Z",
        consumed_at: null,
      },
    ]);

    const response = await handleActionApprovalRequest(
      new Request(
        "https://angus.test/api/v1/action-approvals",
        { method: "GET" }
      ),
      env
    );

    const body = await response!.json();

    expect(response?.status).toBe(200);
    expect(body.approvals).toHaveLength(1);
    expect(body.approvals[0].approval_id).toBe("approval-001");
    expect(body.approvals[0].action_payload).toBeUndefined();
    expect(database.bind).toHaveBeenCalledWith(
      "user-verified",
      50
    );
  });

  it("refuse la liste sans permission read", async () => {
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["modify"],
    });

    const response = await handleActionApprovalRequest(
      new Request(
        "https://angus.test/api/v1/action-approvals",
        { method: "GET" }
      ),
      env
    );

    expect(response?.status).toBe(403);
  });

  it("refuse une limite superieure a 100", async () => {
    const response = await handleActionApprovalRequest(
      new Request(
        "https://angus.test/api/v1/action-approvals?limit=101",
        { method: "GET" }
      ),
      env
    );

    expect(response?.status).toBe(400);
  });

  it("autorise une nouvelle approbation pour une etape en echec", async () => {
    configureMissionDatabase(
      createApprovalMission({
        status: "failed",
        steps: [
          {
            id: "step-001",
            missionId: "mission-001",
            status: "failed",
          },
        ],
      })
    );

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "mission.step.retry-ai",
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
        toolId: "mission.step.retry-ai",
        payload: {
          missionId: "mission-001",
          stepId: "step-001",
        },
      }
    );
  });

  it("refuse une reprise si la mission n'est pas en echec", async () => {
    configureMissionDatabase(
      createApprovalMission({
        status: "running",
        steps: [
          {
            id: "step-001",
            missionId: "mission-001",
            status: "failed",
          },
        ],
      })
    );

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "mission.step.retry-ai",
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

  it("refuse une reprise si l'etape n'est pas en echec", async () => {
    configureMissionDatabase(
      createApprovalMission({
        status: "failed",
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
        toolId: "mission.step.retry-ai",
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

  it("refuse une reprise pour une mission appartenant a un autre utilisateur", async () => {
    configureMissionDatabase(
      createApprovalMission({
        userId: "another-user",
        status: "failed",
        steps: [
          {
            id: "step-001",
            missionId: "mission-001",
            status: "failed",
          },
        ],
      })
    );

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "mission.step.retry-ai",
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

  it("refuse une reprise si plusieurs etapes ont le meme identifiant", async () => {
    configureMissionDatabase(
      createApprovalMission({
        status: "failed",
        steps: [
          {
            id: "step-001",
            missionId: "mission-001",
            status: "failed",
          },
          {
            id: "step-001",
            missionId: "mission-001",
            status: "failed",
          },
        ],
      })
    );

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "mission.step.retry-ai",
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

  it("refuse une etape dont le missionId ne correspond pas", async () => {
    configureMissionDatabase(
      createApprovalMission({
        status: "failed",
        steps: [
          {
            id: "step-001",
            missionId: "another-mission",
            status: "failed",
          },
        ],
      })
    );

    const response = await handleActionApprovalRequest(
      createRequest("/api/v1/action-approvals", {
        toolId: "mission.step.retry-ai",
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

});
