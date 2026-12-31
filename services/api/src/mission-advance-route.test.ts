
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

const identity = {
  userId: "user-verified",
  issuer: "firebase",
  authenticatedAt: "2026-12-16T07:00:00.000Z",
};

const context = {
  identity,
  permissions: ["read", "prepare"],
};

function createMission(overrides: Record<string, unknown> = {}) {
  const id = "mission-001";

  return {
    id,
    userId: "user-verified",
    title: "Organiser la semaine",
    objective: "Préparer les tâches de la semaine.",
    status: "planned",
    createdAt: "2026-12-16T07:00:00.000Z",
    updatedAt: "2026-12-16T07:00:00.000Z",
    steps: [
      {
        id: "step-001",
        missionId: id,
        title: "Analyser les tâches",
        description: "Identifier les priorités.",
        status: "ready",
        skillIds: [],
        toolIds: [],
        requiredPermissions: ["prepare"],
        dependsOn: [],
      },
    ],
    ...overrides,
  };
}

const env = {
  ANGUS_FIREBASE_PROJECT_ID: "angus-55e6d",
  DB: {} as never,
} as Parameters<typeof handleMissionAdvanceRequest>[1];

function createRequest(
  path = "/api/v1/missions/mission-001/advance",
  method = "POST"
) {
  return new Request(`https://angus.test${path}`, {
    method,
    headers: {
      Authorization: "Bearer test-token",
    },
  });
}

describe("ANGUS — Orchestration des missions", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue(context);
    mocks.getMission.mockResolvedValue(createMission());
    mocks.reserveReadyMissionSteps.mockResolvedValue({ status: "reserved" });
    mocks.transitionMissionStep.mockResolvedValue({ status: "updated" });

    mocks.AIHubProvider.mockImplementation(class {
      id = "ai-hub";
      model = "managed-by-ai-hub";
      generate = vi.fn();
    });

    mocks.executeMissionStepWithAI.mockImplementation(async (_database, input) => ({
      status: "completed",
      missionId: input.missionId,
      stepId: input.stepId,
      result: {
        content: "Analyse terminée.",
        provider: "groq",
        model: "test-model",
      },
    }));
  });

  it("ignore une route qui ne concerne pas l'orchestration", async () => {
    const response = await handleMissionAdvanceRequest(
      createRequest("/api/v1/unknown"),
      env
    );

    expect(response).toBeNull();
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
  });

  it("refuse les méthodes autres que POST", async () => {
    const response = await handleMissionAdvanceRequest(
      createRequest("/api/v1/missions/mission-001/advance", "GET"),
      env
    );

    expect(response?.status).toBe(405);
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
  });

  it("refuse une requête sans authentification", async () => {
    mocks.authenticateRequest.mockResolvedValue(null);

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    expect(response?.status).toBe(401);
    expect(mocks.getMission).not.toHaveBeenCalled();
  });

  it("refuse un utilisateur sans permission prepare", async () => {
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["read"],
    });

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    expect(response?.status).toBe(403);
    expect(mocks.getMission).not.toHaveBeenCalled();
  });

  it("signale une indisponibilité du contrôle des permissions", async () => {
    mocks.buildAuthenticatedContext.mockRejectedValue(
      new Error("D1 unavailable")
    );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    expect(response?.status).toBe(503);
    expect(mocks.getMission).not.toHaveBeenCalled();
  });

  it("refuse une mission appartenant à un autre utilisateur", async () => {
    mocks.getMission.mockResolvedValue(null);

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    expect(response?.status).toBe(404);

    expect(mocks.getMission).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      "mission-001"
    );

    expect(mocks.executeMissionStepWithAI).not.toHaveBeenCalled();
  });

  it("refuse un identifiant de mission invalide", async () => {
    const response = await handleMissionAdvanceRequest(
      createRequest("/api/v1/missions/%2F/advance"),
      env
    );

    expect(response?.status).toBe(400);
    expect(mocks.getMission).not.toHaveBeenCalled();
  });

  it("indique lorsqu'une mission est en pause sans exécuter d'étape", async () => {
    mocks.getMission.mockResolvedValue(
      createMission({
        status: "paused",
        steps: [
          {
            ...createMission().steps[0],
            status: "ready",
          },
        ],
      })
    );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("paused");
    expect(mocks.executeMissionStepWithAI).not.toHaveBeenCalled();
  });

  it("indique lorsqu'une mission attend une approbation", async () => {
    mocks.getMission.mockResolvedValue(
      createMission({
        status: "awaiting_approval",
        steps: [
          {
            ...createMission().steps[0],
            status: "awaiting_approval",
          },
        ],
      })
    );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("approval_required");
    expect(mocks.executeMissionStepWithAI).not.toHaveBeenCalled();
  });

  it("attend les dépendances avant de lancer une étape", async () => {
    const first = createMission().steps[0];

    mocks.getMission.mockResolvedValue(
      createMission({
        steps: [
          {
            ...first,
            status: "pending",
          },
          {
            ...first,
            id: "step-002",
            title: "Préparer le planning",
            status: "pending",
            dependsOn: ["step-001"],
          },
        ],
      })
    );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("waiting_dependencies");
    expect(mocks.executeMissionStepWithAI).not.toHaveBeenCalled();
  });

  it("transmet une étape prête au moteur IA et renvoie son résultat enregistré", async () => {
    const stepResult = {
      content: "Analyse terminée.",
      provider: "groq",
      model: "test-model",
    };

    mocks.getMission
      .mockResolvedValueOnce(createMission())
      .mockResolvedValueOnce(
        createMission({
          status: "completed",
          steps: [
            {
              ...createMission().steps[0],
              status: "completed",
              result: stepResult,
            },
          ],
        })
      );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("mission_completed");
    expect(result.processedStepIds).toEqual(["step-001"]);

    expect(result.mission).toMatchObject({
      id: "mission-001",
      status: "completed",
      steps: [
        {
          id: "step-001",
          status: "completed",
          result: stepResult,
        },
      ],
    });

    expect(result.processedSteps).toMatchObject([
      {
        stepId: "step-001",
        status: "completed",
        result: stepResult,
      },
    ]);

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledWith(
      env.DB,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-verified",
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

  it("enchaîne deux étapes successives en respectant leurs dépendances", async () => {
    const firstStep = createMission().steps[0];

    const secondStep = {
      ...firstStep,
      id: "step-002",
      title: "Préparer le planning",
      status: "pending",
      dependsOn: ["step-001"],
    };

    const firstResult = {
      content: "Analyse terminée.",
      provider: "groq",
      model: "test-model",
    };

    const secondResult = {
      content: "Planning préparé.",
      provider: "groq",
      model: "test-model",
    };

    mocks.getMission
      .mockResolvedValueOnce(
        createMission({
          steps: [firstStep, secondStep],
        })
      )
      .mockResolvedValueOnce(
        createMission({
          steps: [
            {
              ...firstStep,
              status: "completed",
              result: firstResult,
            },
            {
              ...secondStep,
              status: "ready",
            },
          ],
        })
      )
      .mockResolvedValueOnce(
        createMission({
          status: "completed",
          steps: [
            {
              ...firstStep,
              status: "completed",
              result: firstResult,
            },
            {
              ...secondStep,
              status: "completed",
              result: secondResult,
            },
          ],
        })
      );

    mocks.executeMissionStepWithAI
      .mockResolvedValueOnce({
        status: "completed",
        missionId: "mission-001",
        stepId: "step-001",
        result: firstResult,
      })
      .mockResolvedValueOnce({
        status: "completed",
        missionId: "mission-001",
        stepId: "step-002",
        result: secondResult,
      });

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("mission_completed");
    expect(result.processedStepIds).toEqual([
      "step-001",
      "step-002",
    ]);

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(2);

    expect(mocks.executeMissionStepWithAI).toHaveBeenNthCalledWith(
      1,
      env.DB,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-verified",
        permissions: ["read", "prepare"],
        agentId: "planner",
        preparationOnly: true,
        retry: false,
        verifyResult: false,
        searchWeb: expect.any(Function),
        enrichWebSources: expect.any(Function),
        loadDocumentaryReferences: expect.any(Function),
        loadAIHubServiceContext: expect.anything(),
      },
      expect.any(Object),
      null
    );

    expect(mocks.executeMissionStepWithAI).toHaveBeenNthCalledWith(
      2,
      env.DB,
      {
        missionId: "mission-001",
        stepId: "step-002",
        userId: "user-verified",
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

    expect(mocks.getMission).toHaveBeenCalledTimes(3);
  });

  it("ne lance pas directement une étape modify ou sensitive", async () => {
    mocks.getMission.mockResolvedValue(
      createMission({
        steps: [
          {
            ...createMission().steps[0],
            requiredPermissions: ["modify"],
          },
        ],
      })
    );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("action_execution_required");
    expect(mocks.executeMissionStepWithAI).not.toHaveBeenCalled();
  });

  it("retourne un résultat en échec sans masquer l'état de la mission", async () => {
    mocks.executeMissionStepWithAI.mockResolvedValue({
      status: "failed",
      missionId: "mission-001",
      stepId: "step-001",
      error: "Échec du fournisseur IA.",
    });

    mocks.getMission
      .mockResolvedValueOnce(createMission())
      .mockResolvedValueOnce(
        createMission({
          status: "failed",
          steps: [
            {
              ...createMission().steps[0],
              status: "failed",
            },
          ],
        })
      );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("step_failed");
    expect(result.processedSteps[0].error).toBe(
      "Échec du fournisseur IA."
    );
  });

  it("demande une approbation de reprise sans rejouer les étapes terminées", async () => {
    const firstStep = createMission().steps[0];

    const firstResult = {
      content: "Analyse déjà terminée.",
      provider: "groq",
      model: "test-model",
    };

    const failedStep = {
      ...firstStep,
      id: "step-002",
      title: "Préparer le planning",
      status: "failed",
      dependsOn: ["step-001"],
    };

    mocks.getMission.mockResolvedValue(
      createMission({
        status: "failed",
        steps: [
          {
            ...firstStep,
            status: "completed",
            result: firstResult,
          },
          failedStep,
        ],
      })
    );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("retry_requires_approval");
    expect(result.nextAction).toEqual({
      action: "retry_requires_approval",
      stepId: "step-002",
    });

    expect(mocks.executeMissionStepWithAI).not.toHaveBeenCalled();
        expect(mocks.AIHubProvider).not.toHaveBeenCalled();
    expect(mocks.getMission).toHaveBeenCalledTimes(1);
  });

  it("relance uniquement l’étape en échec choisie explicitement et conserve les étapes terminées", async () => {
    const first = createMission().steps[0];
    const done = { ...first, status: "completed", result: { content: "Résultat à conserver" } };
    const failed = { ...first, id: "step-002", status: "failed", error: "Vérification refusée : citation absente", dependsOn: [first.id] };
    const next = { ...first, id: "step-003", status: "pending", dependsOn: [failed.id] };
    const before = createMission({ status: "failed", steps: [done, failed, next] });
    const after = createMission({ status: "running", steps: [done, { ...failed, status: "completed", result: { content: "Corrigé" } }, { ...next, status: "ready" }] });
    mocks.getMission.mockResolvedValueOnce(before).mockResolvedValueOnce(after);
    const request = new Request("https://angus.test/api/v1/missions/mission-001/advance", {
      method: "POST", headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ retryStepId: failed.id }),
    });
    const response = await handleMissionAdvanceRequest(request, env);
    expect(response?.status).toBe(200);
    const result = await response?.json();
    expect(result.outcome).toBe("step_completed");
    expect(result.processedStepIds).toEqual(["step-002"]);
    expect(result.executionLimit).toBe(1);
    expect(result.mission.steps[0]).toEqual(done);
    expect(result.mission.steps[2].status).toBe("ready");
    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(1);
    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledWith(env.DB, expect.objectContaining({ stepId: failed.id, retry: true, preparationOnly: false }), expect.any(Object), null);
    expect(mocks.reserveReadyMissionSteps).not.toHaveBeenCalled();
  });

  it.each([
    { status: "completed" },
    { requiredPermissions: ["modify"] },
    { requiredPermissions: ["sensitive"] },
    { dependsOn: ["unfinished"] },
    { retryNotBeforeMs: Date.now() + 3600000 },
  ])("refuse la reprise explicite interdite (%j)", async (override) => {
    const step = { ...createMission().steps[0], status: "failed", ...override };
    mocks.getMission.mockResolvedValue(createMission({ status: "failed", steps: [step] }));
    const response = await handleMissionAdvanceRequest(new Request("https://angus.test/api/v1/missions/mission-001/advance", {
      method: "POST", headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ retryStepId: step.id }),
    }), env);
    expect(response?.status).toBe(409);
    expect(mocks.executeMissionStepWithAI).not.toHaveBeenCalled();
    expect(mocks.AIHubProvider).not.toHaveBeenCalled();
  });

  it("reprend automatiquement un échec HTTP 502 puis poursuit sans rejouer les étapes terminées", async () => {
    const first = createMission().steps[0];
    const failed = {
      ...first,
      id: "step-002",
      title: "Lister les axes de recherche",
      status: "failed",
      dependsOn: ["step-001"],
      error: "Fournisseur IA ai-hub : provider temporarily unavailable (HTTP 502).",
    };
    const nextStep = {
      ...first,
      id: "step-003",
      title: "Collecter les données factuelles",
      status: "pending",
      dependsOn: ["step-002"],
    };
    const completedFirst = {
      ...first,
      status: "completed",
      result: { content: "Objectifs validés." },
    };
    const failedMission = createMission({
      status: "failed",
      steps: [completedFirst, failed, nextStep],
    });
    const afterRetry = createMission({
      status: "running",
      steps: [
        completedFirst,
        { ...failed, status: "completed", result: { content: "Axes recensés." }, error: undefined },
        { ...nextStep, status: "ready" },
      ],
    });
    const completed = createMission({
      status: "completed",
      steps: [
        completedFirst,
        { ...failed, status: "completed", result: { content: "Axes recensés." }, error: undefined },
        { ...nextStep, status: "completed", result: { content: "Données collectées." } },
      ],
    });
    mocks.getMission
      .mockResolvedValueOnce(failedMission)
      .mockResolvedValueOnce(afterRetry)
      .mockResolvedValueOnce(completed);
    mocks.executeMissionStepWithAI
      .mockResolvedValueOnce({
        status: "completed",
        missionId: "mission-001",
        stepId: "step-002",
        result: { content: "Axes recensés.", provider: "groq", model: "test-model" },
      })
      .mockResolvedValueOnce({
        status: "completed",
        missionId: "mission-001",
        stepId: "step-003",
        result: { content: "Données collectées.", provider: "groq", model: "test-model" },
      });

    const response = await handleMissionAdvanceRequest(createRequest(), env);
    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("mission_completed");
    expect(result.processedStepIds).toEqual(["step-002", "step-003"]);
    expect(mocks.executeMissionStepWithAI).toHaveBeenNthCalledWith(
      1,
      env.DB,
      expect.objectContaining({
        stepId: "step-002",
        retry: true,
        preparationOnly: false,
        verifyResult: false,
      }),
      expect.any(Object),
      null
    );
    expect(mocks.executeMissionStepWithAI).toHaveBeenNthCalledWith(
      2,
      env.DB,
      expect.objectContaining({
        stepId: "step-003",
        preparationOnly: true,
        verifyResult: true,
      }),
      expect.any(Object),
      null
    );
  });

  it("reprend automatiquement un échec HTTP 429 puis poursuit sans rejouer les étapes terminées", async () => {
    const first = createMission().steps[0];
    const failed = {
      ...first,
      id: "step-002",
      title: "Lister les axes de recherche",
      status: "failed",
      dependsOn: ["step-001"],
      error: "Fournisseur IA ai-hub : quota or rate limit reached (HTTP 429).",
    };
    const nextStep = {
      ...first,
      id: "step-003",
      title: "Collecter les données factuelles",
      status: "pending",
      dependsOn: ["step-002"],
    };
    const completedFirst = {
      ...first,
      status: "completed",
      result: { content: "Objectifs validés." },
    };
    const failedMission = createMission({
      status: "failed",
      steps: [completedFirst, failed, nextStep],
    });
    const afterRetry = createMission({
      status: "running",
      steps: [
        completedFirst,
        { ...failed, status: "completed", result: { content: "Axes recensés." }, error: undefined },
        { ...nextStep, status: "ready" },
      ],
    });
    const completed = createMission({
      status: "completed",
      steps: [
        completedFirst,
        { ...failed, status: "completed", result: { content: "Axes recensés." }, error: undefined },
        { ...nextStep, status: "completed", result: { content: "Données collectées." } },
      ],
    });
    mocks.getMission
      .mockResolvedValueOnce(failedMission)
      .mockResolvedValueOnce(afterRetry)
      .mockResolvedValueOnce(completed);
    mocks.executeMissionStepWithAI
      .mockResolvedValueOnce({
        status: "completed",
        missionId: "mission-001",
        stepId: "step-002",
        result: { content: "Axes recensés.", provider: "groq", model: "test-model" },
      })
      .mockResolvedValueOnce({
        status: "completed",
        missionId: "mission-001",
        stepId: "step-003",
        result: { content: "Données collectées.", provider: "groq", model: "test-model" },
      });

    const response = await handleMissionAdvanceRequest(createRequest(), env);
    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("mission_completed");
    expect(result.processedStepIds).toEqual(["step-002", "step-003"]);
    expect(mocks.executeMissionStepWithAI).toHaveBeenNthCalledWith(
      1,
      env.DB,
      expect.objectContaining({
        stepId: "step-002",
        retry: true,
        preparationOnly: false,
        verifyResult: false,
      }),
      expect.any(Object),
      null
    );
    expect(mocks.executeMissionStepWithAI).toHaveBeenNthCalledWith(
      2,
      env.DB,
      expect.objectContaining({
        stepId: "step-003",
        preparationOnly: true,
        verifyResult: true,
      }),
      expect.any(Object),
      null
    );
  });

  it("s'arrête après cinq étapes et conserve la sixième comme prochaine action", async () => {
    const template = createMission().steps[0];

    const steps = Array.from({ length: 6 }, (_, index) => ({
      ...template,
      id: `step-${String(index + 1).padStart(3, "0")}`,
      title: `Étape ${index + 1}`,
      status: "ready",
      dependsOn: [],
    }));

    const afterFiveSteps = createMission({
      steps: steps.map((step, index) => ({
        ...step,
        status: index < 5 ? "completed" : "ready",
        result: index < 5 ? { content: `Résultat ${index + 1}` } : undefined,
      })),
    });

    mocks.getMission
      .mockResolvedValueOnce(createMission({ steps }))
      .mockResolvedValueOnce(afterFiveSteps);

    mocks.executeMissionStepWithAI.mockImplementation(
      async (_database, input) => ({
        status: "completed",
        missionId: "mission-001",
        stepId: input.stepId,
        result: {
          content: `Résultat de ${input.stepId}`,
          provider: "groq",
          model: "test-model",
        },
      })
    );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("step_limit_reached");

    expect(result.processedStepIds).toEqual([
      "step-001",
      "step-002",
      "step-003",
      "step-004",
      "step-005",
    ]);

    expect(result.nextAction).toEqual({
      action: "execute",
      stepId: "step-006",
    });

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(5);
    expect(mocks.getMission).toHaveBeenCalledTimes(2);
    expect(mocks.reserveReadyMissionSteps).toHaveBeenCalledTimes(1);
  });

  it("reprend au sixième élément lors d'un nouvel appel sans rejouer les cinq premiers", async () => {
    const template = createMission().steps[0];

    const steps = Array.from({ length: 6 }, (_, index) => ({
      ...template,
      id: `step-${String(index + 1).padStart(3, "0")}`,
      title: `Étape ${index + 1}`,
      status: "ready",
      dependsOn: [],
    }));

    const completedSnapshots = Array.from(
      { length: 5 },
      (_, completedCount) =>
        createMission({
          steps: steps.map((step, index) => ({
            ...step,
            status: index <= completedCount
              ? "completed"
              : "ready",
            result: index <= completedCount
              ? { content: `Résultat ${index + 1}` }
              : undefined,
          })),
        })
    );

    const afterFiveSteps = completedSnapshots[4];

    const afterSixSteps = createMission({
      status: "completed",
      steps: steps.map((step) => ({
        ...step,
        status: "completed",
        result: {
          content: `Résultat ${step.id}`,
          provider: "groq",
          model: "test-model",
        },
      })),
    });

    mocks.getMission
      .mockResolvedValueOnce(createMission({ steps }))
      .mockResolvedValueOnce(afterFiveSteps)
      .mockResolvedValueOnce(afterFiveSteps)
      .mockResolvedValueOnce(afterSixSteps);

    mocks.executeMissionStepWithAI.mockImplementation(
      async (_database, input) => ({
        status: "completed",
        missionId: "mission-001",
        stepId: input.stepId,
        result: {
          content: `Résultat ${input.stepId}`,
          provider: "groq",
          model: "test-model",
        },
      })
    );

    const firstResponse = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const firstResult = await firstResponse?.json();

    expect(firstResponse?.status).toBe(200);
    expect(firstResult.outcome).toBe("step_limit_reached");
    expect(firstResult.processedStepIds).toEqual([
      "step-001",
      "step-002",
      "step-003",
      "step-004",
      "step-005",
    ]);
    expect(firstResult.nextAction).toEqual({
      action: "execute",
      stepId: "step-006",
    });

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(5);

    const secondResponse = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const secondResult = await secondResponse?.json();

    expect(secondResponse?.status).toBe(200);
    expect(secondResult.outcome).toBe("mission_completed");
    expect(secondResult.processedStepIds).toEqual(["step-006"]);
    expect(secondResult.mission.status).toBe("completed");

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(6);
    expect(mocks.executeMissionStepWithAI).toHaveBeenNthCalledWith(
      6,
      env.DB,
      {
        missionId: "mission-001",
        stepId: "step-006",
        userId: "user-verified",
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

    expect(mocks.getMission).toHaveBeenCalledTimes(4);
  });

  it("bloque une double exécution si l'étape terminée reste prête dans le stockage", async () => {
    const mission = createMission();

    mocks.getMission
      .mockResolvedValueOnce(mission)
      .mockResolvedValueOnce(mission);

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("blocked");
    expect(result.nextAction).toMatchObject({
      action: "blocked",
    });

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(1);
    expect(mocks.getMission).toHaveBeenCalledTimes(2);
  });

  it("signale une erreur du stockage ou du moteur", async () => {
    mocks.getMission.mockRejectedValue(
      new Error("D1 unavailable")
    );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(500);
    expect(result.code).toBe("MISSION_ADVANCE_FAILED");
  });

  it("arrête l'enchaînement si la mission est mise en pause entre deux étapes", async () => {
    const firstStep = createMission().steps[0];

    const secondStep = {
      ...firstStep,
      id: "step-002",
      title: "Préparer le planning",
      status: "pending",
      dependsOn: ["step-001"],
    };

    mocks.getMission
      .mockResolvedValueOnce(
        createMission({
          steps: [firstStep, secondStep],
        })
      )
      .mockResolvedValueOnce(
        createMission({
          status: "paused",
          steps: [
            {
              ...firstStep,
              status: "completed",
            },
            {
              ...secondStep,
              status: "ready",
            },
          ],
        })
      );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("paused");
    expect(result.processedStepIds).toEqual(["step-001"]);

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(1);
    expect(mocks.getMission).toHaveBeenCalledTimes(2);
  });

  it("arrête l'enchaînement si la mission est annulée entre deux étapes", async () => {
    const firstStep = createMission().steps[0];

    const secondStep = {
      ...firstStep,
      id: "step-002",
      title: "Préparer le planning",
      status: "pending",
      dependsOn: ["step-001"],
    };

    mocks.getMission
      .mockResolvedValueOnce(
        createMission({
          steps: [firstStep, secondStep],
        })
      )
      .mockResolvedValueOnce(
        createMission({
          status: "cancelled",
          steps: [
            {
              ...firstStep,
              status: "completed",
            },
            {
              ...secondStep,
              status: "ready",
            },
          ],
        })
      );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("cancelled");
    expect(result.processedStepIds).toEqual(["step-001"]);

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(1);
    expect(mocks.getMission).toHaveBeenCalledTimes(2);
  });

  it("réserve et exécute en parallèle les étapes indépendantes", async () => {
    const first = createMission().steps[0];
    const second = {
      ...first,
      id: "step-002",
      title: "Préparer les priorités",
    };
    const initialMission = createMission({ steps: [first, second] });
    const completedMission = createMission({
      status: "completed",
      steps: [
        { ...first, status: "completed", result: { content: "Résultat 1" } },
        { ...second, status: "completed", result: { content: "Résultat 2" } },
      ],
    });
    mocks.getMission
      .mockResolvedValueOnce(initialMission)
      .mockResolvedValueOnce(completedMission);
    mocks.executeMissionStepWithAI.mockImplementation(async (_database, input) => ({
      status: "completed",
      missionId: input.missionId,
      stepId: input.stepId,
      result: { content: `Résultat ${input.stepId}`, provider: "groq", model: "test-model" },
    }));

    const response = await handleMissionAdvanceRequest(createRequest(), env);
    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("mission_completed");
    expect(result.collaborationMode).toBe("parallel");
    expect(result.processedStepIds).toEqual(["step-001", "step-002"]);
    expect(mocks.reserveReadyMissionSteps).toHaveBeenCalledWith(
      env.DB,
      { missionId: "mission-001", stepIds: ["step-001", "step-002"], userId: identity.userId }
    );
    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(2);
    const parallelCalls = mocks.executeMissionStepWithAI.mock.calls;
    expect(parallelCalls[0][1].verifyResult).toBe(false);
    expect(parallelCalls[1][1].verifyResult).toBe(true);
    for (const call of parallelCalls) {
      expect(call[1].reserved).toBe(true);
      expect(call[1].preparationOnly).toBe(true);
    }
  });

  it("exécute les couches hybrides en parallèle puis séquentiellement", async () => {
    const first = createMission().steps[0];
    const second = { ...first, id: "step-002", title: "Deuxième étape" };
    const third = {
      ...first,
      id: "step-003",
      title: "Étape dépendante",
      status: "pending",
      dependsOn: ["step-001"],
    };
    const initialMission = createMission({ steps: [first, second, third] });
    const afterParallelLayer = createMission({
      status: "running",
      steps: [
        { ...first, status: "completed", result: { content: "Résultat 1" } },
        { ...second, status: "completed", result: { content: "Résultat 2" } },
        { ...third, status: "ready" },
      ],
    });
    const completedMission = createMission({
      status: "completed",
      steps: [
        { ...first, status: "completed", result: { content: "Résultat 1" } },
        { ...second, status: "completed", result: { content: "Résultat 2" } },
        { ...third, status: "completed", result: { content: "Résultat 3" } },
      ],
    });
    mocks.getMission
      .mockResolvedValueOnce(initialMission)
      .mockResolvedValueOnce(afterParallelLayer)
      .mockResolvedValueOnce(completedMission);
    mocks.executeMissionStepWithAI.mockImplementation(async (_database, input) => ({
      status: "completed",
      missionId: input.missionId,
      stepId: input.stepId,
      result: { content: `Résultat ${input.stepId}`, provider: "groq", model: "test-model" },
    }));

    const response = await handleMissionAdvanceRequest(createRequest(), env);
    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("mission_completed");
    expect(result.collaborationMode).toBe("hybrid");
    expect(result.processedStepIds).toEqual(["step-001", "step-002", "step-003"]);
    expect(mocks.reserveReadyMissionSteps).toHaveBeenCalledTimes(1);
    expect(mocks.reserveReadyMissionSteps).toHaveBeenCalledWith(
      env.DB,
      { missionId: "mission-001", stepIds: ["step-001", "step-002"], userId: identity.userId }
    );
    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(3);
    expect(mocks.executeMissionStepWithAI.mock.calls[0][1].reserved).toBe(true);
    expect(mocks.executeMissionStepWithAI.mock.calls[1][1].reserved).toBe(true);
    expect(mocks.executeMissionStepWithAI.mock.calls[2][1].reserved).toBeUndefined();
  });

  it("arrête l'enchaînement lorsqu'une étape suivante attend une approbation", async () => {
    const firstStep = createMission().steps[0];

    const secondStep = {
      ...firstStep,
      id: "step-002",
      title: "Valider le planning",
      status: "pending",
      dependsOn: ["step-001"],
    };

    mocks.getMission
      .mockResolvedValueOnce(
        createMission({
          steps: [firstStep, secondStep],
        })
      )
      .mockResolvedValueOnce(
        createMission({
          status: "awaiting_approval",
          steps: [
            {
              ...firstStep,
              status: "completed",
            },
            {
              ...secondStep,
              status: "awaiting_approval",
            },
          ],
        })
      );

    const response = await handleMissionAdvanceRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.outcome).toBe("approval_required");
    expect(result.processedStepIds).toEqual(["step-001"]);
    expect(result.nextAction).toEqual({
      action: "approval_required",
      stepId: "step-002",
    });

    expect(mocks.executeMissionStepWithAI).toHaveBeenCalledTimes(1);
    expect(mocks.getMission).toHaveBeenCalledTimes(2);
  });
});
