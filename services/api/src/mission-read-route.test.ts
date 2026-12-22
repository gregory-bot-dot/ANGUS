
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  getMission: vi.fn(),
  listMissions: vi.fn(),
  deleteMission: vi.fn(),
  deleteAllMissions: vi.fn(),
  listMissionEvents: vi.fn(),
  listMissionStepEvents: vi.fn(),
}));

vi.mock("./auth.js", () => ({
  authenticateRequest: mocks.authenticateRequest,
}));

vi.mock("./context.js", () => ({
  buildAuthenticatedContext: mocks.buildAuthenticatedContext,
}));

vi.mock("./mission-store.js", () => ({
  getMission: mocks.getMission,
  listMissions: mocks.listMissions,
  deleteMission: mocks.deleteMission,
  deleteAllMissions: mocks.deleteAllMissions,
}));

vi.mock("./mission-event-store.js", () => ({
  listMissionEvents: mocks.listMissionEvents,
}));

vi.mock("./mission-step-event-store.js", () => ({
  listMissionStepEvents: mocks.listMissionStepEvents,
}));

import { handleMissionReadRequest } from "./mission-read-route.js";

const identity = {
  userId: "user-verified",
  issuer: "firebase",
  authenticatedAt: "2026-12-13T10:00:00.000Z",
};

const context = {
  identity,
  permissions: ["read", "prepare", "modify"],
};

const mission = {
  id: "mission-001",
  userId: "user-verified",
  title: "Organiser la semaine",
  objective: "Préparer les tâches de la semaine.",
  status: "planned",
  createdAt: "2026-12-13T10:00:00.000Z",
  updatedAt: "2026-12-13T10:00:00.000Z",
  steps: [
    {
      id: "step-001",
      missionId: "mission-001",
      title: "Analyser les tâches",
      description: "Identifier les priorités.",
      status: "ready",
      skillIds: ["organisation"],
      toolIds: [],
      requiredPermissions: ["prepare"],
      dependsOn: [],
    },
  ],
};

const events = [
  {
    id: "event-001",
    mission_id: "mission-001",
    user_id: "user-verified",
    actor_user_id: "user-verified",
    event_type: "paused",
    from_status: "planned",
    to_status: "paused",
    created_at: "2026-12-13T11:00:00.000Z",
  },
];

const expectedProgress = {
  totalSteps: 1,
  completedSteps: 0,
  readySteps: 1,
  runningSteps: 0,
  awaitingApprovalSteps: 0,
  pendingSteps: 0,
  failedSteps: 0,
  skippedSteps: 0,
  cancelledSteps: 0,
  percentage: 0,
};

const env = {
  ANGUS_FIREBASE_PROJECT_ID: "angus-55e6d",
  DB: {} as never,
} as Parameters<typeof handleMissionReadRequest>[1];

function createRequest(path: string) {
  return new Request(`https://angus.test${path}`, {
    method: "GET",
    headers: {
      Authorization: "Bearer test-token",
    },
  });
}

describe("ANGUS API — Consultation des missions", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue(context);
    mocks.listMissions.mockResolvedValue([mission]);
    mocks.deleteMission.mockResolvedValue("deleted");
    mocks.deleteAllMissions.mockResolvedValue({ deleted: 2, retainedRunning: 1 });
    mocks.getMission.mockResolvedValue(mission);
    mocks.listMissionEvents.mockResolvedValue(events);
    mocks.listMissionStepEvents.mockResolvedValue([
      {
        id: "step-event-001",
        mission_id: "mission-001",
        step_id: "step-001",
        user_id: "user-verified",
        actor_user_id: "user-verified",
        event_type: "completed",
        from_status: "running",
        to_status: "completed",
        created_at: "2026-12-16T08:00:00.000Z",
      },
    ]);
  });

  it("ignore les routes qui ne concernent pas les missions", async () => {
    const response = await handleMissionReadRequest(
      createRequest("/api/v1/unknown"),
      env
    );

    expect(response).toBeNull();
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
  });

  it("laisse la route de préparation /missions/plan au gestionnaire dédié", async () => {
    const response = await handleMissionReadRequest(
      new Request("https://angus.test/api/v1/missions/plan", { method: "POST" }),
      env
    );
    expect(response).toBeNull();
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
  });

  it("refuse les méthodes autres que GET", async () => {
    const response = await handleMissionReadRequest(
      new Request("https://angus.test/api/v1/missions", {
        method: "POST",
      }),
      env
    );

    expect(response?.status).toBe(405);
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
  });

  it("refuse une consultation sans authentification", async () => {
    mocks.authenticateRequest.mockResolvedValue(null);

    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions"),
      env
    );

    expect(response?.status).toBe(401);
    expect(mocks.listMissions).not.toHaveBeenCalled();
  });

  it("refuse un utilisateur sans permission read", async () => {
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["prepare"],
    });

    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions"),
      env
    );

    expect(response?.status).toBe(403);
    expect(mocks.listMissions).not.toHaveBeenCalled();
  });

  it("signale une indisponibilité du contrôle des permissions", async () => {
    mocks.buildAuthenticatedContext.mockRejectedValue(
      new Error("Database unavailable")
    );

    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions"),
      env
    );

    expect(response?.status).toBe(503);
    expect(mocks.listMissions).not.toHaveBeenCalled();
  });

  it("liste uniquement les missions de l'utilisateur authentifié", async () => {
    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");
    expect(result.missions).toHaveLength(1);
    expect(result.missions[0].id).toBe("mission-001");

    expect(result.missions[0].nextAction).toEqual({
      action: "execute",
      stepId: "step-001",
    });

    expect(result.missions[0].readyStepIds).toEqual([
      "step-001",
    ]);

    expect(result.missions[0].progress).toEqual(
      expectedProgress
    );

    expect(result.metadata.count).toBe(1);
    expect(result.metadata.limit).toBe(100);

    expect(mocks.listMissions).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      undefined
    );
  });

  it("filtre les missions par projet", async () => {
    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions?projectId=project-001"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");
    expect(mocks.listMissions).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      "project-001"
    );
  });

  it("refuse un identifiant de projet invalide", async () => {
    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions?projectId=%2F"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(400);
    expect(result.code).toBe("INVALID_PROJECT_ID");
    expect(mocks.listMissions).not.toHaveBeenCalled();
  });

  it("inclut la prochaine action de chaque mission dans la liste", async () => {
    const approvalMission = {
      ...mission,
      id: "mission-002",
      status: "awaiting_approval",
      steps: [
        {
          ...mission.steps[0],
          id: "step-002",
          missionId: "mission-002",
          status: "awaiting_approval",
        },
      ],
    };

    mocks.listMissions.mockResolvedValue([
      mission,
      approvalMission,
    ]);

    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.missions).toHaveLength(2);

    expect(result.missions[0].nextAction).toEqual({
      action: "execute",
      stepId: "step-001",
    });

    expect(result.missions[1].nextAction).toEqual({
      action: "approval_required",
      stepId: "step-002",
    });

    expect(result.missions[0].readyStepIds).toEqual([
      "step-001",
    ]);

    expect(result.missions[1].readyStepIds).toEqual([]);

    expect(result.missions[0].progress).toEqual(
      expectedProgress
    );

    expect(result.missions[1].progress).toEqual({
      ...expectedProgress,
      readySteps: 0,
      awaitingApprovalSteps: 1,
    });
  });

  it("consulte une mission en utilisant l'identité authentifiée", async () => {
    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions/mission-001"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");
    expect(result.mission.id).toBe("mission-001");

    expect(mocks.getMission).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      "mission-001"
    );

    expect(mocks.listMissionStepEvents).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      "mission-001",
      100
    );
  });

  it("inclut les étapes et l'historique dans la consultation détaillée", async () => {
    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions/mission-001"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");
    expect(result.mission.steps).toEqual(mission.steps);
    expect(result.events).toEqual(events);
    expect(result.stepEvents).toHaveLength(1);
    expect(result.stepEvents[0].event_type).toBe("completed");
    expect(result.metadata.stepEventCount).toBe(1);

    expect(result.nextAction).toEqual({
      action: "execute",
      stepId: "step-001",
    });

    expect(result.readyStepIds).toEqual(["step-001"]);
    expect(result.progress).toEqual(expectedProgress);
    expect(result.metadata.eventCount).toBe(1);
    expect(result.metadata.eventLimit).toBe(100);

    expect(mocks.listMissionEvents).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      "mission-001",
      100
    );
  });

  it("indique lorsqu'une étape attend une approbation", async () => {
    mocks.getMission.mockResolvedValue({
      ...mission,
      status: "awaiting_approval",
      steps: [
        {
          ...mission.steps[0],
          status: "awaiting_approval",
        },
      ],
    });

    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions/mission-001"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.nextAction).toEqual({
      action: "approval_required",
      stepId: "step-001",
    });
    expect(result.readyStepIds).toEqual([]);
    expect(result.progress.awaitingApprovalSteps).toBe(1);
    expect(result.progress.percentage).toBe(0);
  });

  it("indique lorsqu'une mission attend ses dépendances", async () => {
    mocks.getMission.mockResolvedValue({
      ...mission,
      steps: [
        {
          ...mission.steps[0],
          status: "pending",
        },
        {
          ...mission.steps[0],
          id: "step-002",
          title: "Préparer le planning",
          status: "pending",
          dependsOn: ["step-001"],
        },
      ],
    });

    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions/mission-001"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.nextAction).toEqual({
      action: "waiting_dependencies",
      stepIds: ["step-002"],
    });
    expect(result.readyStepIds).toEqual([]);
    expect(result.progress.totalSteps).toBe(2);
    expect(result.progress.pendingSteps).toBe(2);
  });

  it("ne permet pas de consulter une mission appartenant à un autre utilisateur", async () => {
    mocks.getMission.mockResolvedValue(null);

    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions/mission-other-user"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(404);
    expect(result.code).toBe("NOT_FOUND");
    expect(mocks.listMissionEvents).not.toHaveBeenCalled();
  });

  it("refuse un identifiant de mission invalide", async () => {
    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions/%2F"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(400);
    expect(result.code).toBe("INVALID_MISSION_ID");
    expect(mocks.getMission).not.toHaveBeenCalled();
  });

  it("signale une indisponibilité du stockage des missions", async () => {
    mocks.listMissions.mockRejectedValue(
      new Error("D1 unavailable")
    );

    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(503);
    expect(result.code).toBe("MISSION_STORAGE_UNAVAILABLE");
  });

  it("ne transmet jamais un userId fourni par le navigateur", async () => {
    await handleMissionReadRequest(
      createRequest(
        "/api/v1/missions/mission-001?userId=attacker-user"
      ),
      env
    );

    expect(mocks.getMission).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      "mission-001"
    );

    expect(mocks.getMission).not.toHaveBeenCalledWith(
      env.DB,
      "attacker-user",
      "mission-001"
    );
  });

  it("consulte l'historique seul avec la limite par défaut", async () => {
    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions/mission-001/events"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.events).toEqual(events);
    expect(result.metadata.limit).toBe(100);

    expect(mocks.listMissionEvents).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      "mission-001",
      100
    );

    expect(result.stepEvents).toHaveLength(1);

    expect(mocks.listMissionStepEvents).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      "mission-001",
      100
    );
  });

  it("respecte la limite demandée pour l'historique seul", async () => {
    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions/mission-001/events?limit=25"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.metadata.limit).toBe(25);

    expect(mocks.listMissionEvents).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      "mission-001",
      25
    );

    expect(mocks.listMissionStepEvents).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      "mission-001",
      25
    );
  });

  it.each(["0", "101", "abc", "1.5"])(
    "refuse une limite invalide : %s",
    async (limit) => {
      const response = await handleMissionReadRequest(
        createRequest(
          `/api/v1/missions/mission-001/events?limit=${limit}`
        ),
        env
      );

      const result = await response?.json();

      expect(response?.status).toBe(400);
      expect(result.code).toBe("INVALID_LIMIT");
      expect(mocks.listMissionEvents).not.toHaveBeenCalled();
    }
  );

  it("ne révèle pas l'historique d'une mission appartenant à un autre utilisateur", async () => {
    mocks.getMission.mockResolvedValue(null);

    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions/mission-other-user/events"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(404);
    expect(result.code).toBe("NOT_FOUND");
    expect(mocks.listMissionEvents).not.toHaveBeenCalled();
    expect(mocks.listMissionStepEvents).not.toHaveBeenCalled();
  });

  it("signale une indisponibilité du stockage de l'historique seul", async () => {
    mocks.listMissionEvents.mockRejectedValue(
      new Error("D1 unavailable")
    );

    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions/mission-001/events"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(503);
    expect(result.code).toBe("MISSION_STORAGE_UNAVAILABLE");
  });

  it("signale une indisponibilité de l'historique dans le détail", async () => {
    mocks.listMissionEvents.mockRejectedValue(
      new Error("D1 unavailable")
    );

    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions/mission-001"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(503);
    expect(result.code).toBe("MISSION_STORAGE_UNAVAILABLE");
  });

  it("signale une indisponibilité de l'historique des étapes", async () => {
    mocks.listMissionStepEvents.mockRejectedValue(
      new Error("D1 unavailable")
    );

    const response = await handleMissionReadRequest(
      createRequest("/api/v1/missions/mission-001/events"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(503);
    expect(result.code).toBe("MISSION_STORAGE_UNAVAILABLE");
  });
  it("supprime une mission individuelle avec l'identité authentifiée", async () => {
    const response = await handleMissionReadRequest(
      new Request("https://angus.test/api/v1/missions/mission-001", {
        method: "DELETE", headers: { Authorization: "Bearer test-token" },
      }), env
    );
    const result = await response?.json();
    expect(response?.status).toBe(200);
    expect(result.deleted).toBe(1);
    expect(mocks.deleteMission).toHaveBeenCalledWith(env.DB, "user-verified", "mission-001");
  });

  it("refuse la suppression si la permission modify manque", async () => {
    mocks.buildAuthenticatedContext.mockResolvedValue({ identity, permissions: ["read"] });
    const response = await handleMissionReadRequest(
      new Request("https://angus.test/api/v1/missions", {
        method: "DELETE", headers: { Authorization: "Bearer test-token" },
      }), env
    );
    expect(response?.status).toBe(403);
    expect(mocks.deleteAllMissions).not.toHaveBeenCalled();
  });

  it("vide l'historique du compte et retourne les missions en cours conservées", async () => {
    const response = await handleMissionReadRequest(
      new Request("https://angus.test/api/v1/missions", {
        method: "DELETE", headers: { Authorization: "Bearer test-token" },
      }), env
    );
    const result = await response?.json();
    expect(response?.status).toBe(200);
    expect(result.deleted).toBe(2);
    expect(result.retainedRunning).toBe(1);
    expect(mocks.deleteAllMissions).toHaveBeenCalledWith(env.DB, "user-verified");
  });

  it("refuse la suppression d'une mission en cours", async () => {
    mocks.deleteMission.mockResolvedValue("running");
    const response = await handleMissionReadRequest(
      new Request("https://angus.test/api/v1/missions/mission-001", {
        method: "DELETE", headers: { Authorization: "Bearer test-token" },
      }), env
    );
    expect(response?.status).toBe(409);
  });

});
