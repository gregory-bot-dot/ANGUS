
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prepareMission: vi.fn(),
  getAvailableSkills: vi.fn(),
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  AIHubProvider: vi.fn(),
  parseAIPlannedMission: vi.fn(),
  buildMissionPlanInput: vi.fn(),
  saveMission: vi.fn(),
  getProject: vi.fn(),
  buildAIHubMissionPlanningContext: vi.fn(),
}));

vi.mock("../../../packages/core/src/index.js", () => ({
  prepareMission: mocks.prepareMission,
}));

vi.mock("../../../packages/core/src/skills.js", () => ({
  getAvailableSkills: mocks.getAvailableSkills,
}));

vi.mock("./auth.js", () => ({
  authenticateRequest: mocks.authenticateRequest,
}));

vi.mock("./context.js", () => ({
  buildAuthenticatedContext: mocks.buildAuthenticatedContext,
}));

vi.mock("./providers/ai-hub.js", () => ({
  AIHubProvider: mocks.AIHubProvider,
}));

vi.mock("./mission-plan-parser.js", () => ({
  parseAIPlannedMission: mocks.parseAIPlannedMission,
}));

vi.mock("./mission-plan-builder.js", () => ({
  buildMissionPlanInput: mocks.buildMissionPlanInput,
}));

vi.mock("./mission-store.js", () => ({
  saveMission: mocks.saveMission,
}));

vi.mock("./project-store.js", () => ({
  getProject: mocks.getProject,
}));

vi.mock("./ai-hub-services.js", () => ({
  buildAIHubMissionPlanningContext: mocks.buildAIHubMissionPlanningContext,
}));

import { handleMissionPlanRequest } from "./mission-plan-route.js";
import { ProviderError } from "./providers/provider-error.js";

const identity = {
  userId: "user-verified",
  issuer: "firebase",
  authenticatedAt: "2026-12-13T10:00:00.000Z",
};

const context = {
  identity,
  permissions: ["read", "prepare"],
};

const provider = {
  id: "ai-hub",
  model: "managed-by-ai-hub",
  generate: vi.fn(),
};

const plan = {
  title: "Organiser la semaine",
  objective: "Préparer les tâches de la semaine.",
  clarificationQuestions: [],
  steps: [
    {
      title: "Lister les tâches",
      description: "Identifier les tâches à réaliser.",
      skillIds: ["organisation"],
      dependsOn: [],
    },
  ],
};

const missionInput = {
  id: "mission-001",
  title: plan.title,
  objective: plan.objective,
  createdAt: "2026-12-13T10:00:00.000Z",
  steps: [],
};

const mission = {
  ...missionInput,
  userId: identity.userId,
  status: "planned",
  steps: [
    {
      id: "step-001",
      missionId: "mission-001",
      title: "Lister les tâches",
      description: "Identifier les tâches à réaliser.",
      status: "ready",
      skillIds: ["organisation"],
      toolIds: [],
      requiredPermissions: ["read"],
      dependsOn: [],
    },
  ],
};

const project = {
  id: "project-001",
  userId: identity.userId,
  name: "Projet familial",
  description: "Organisation familiale.",
  status: "active",
  createdAt: "2026-12-13T10:00:00.000Z",
  updatedAt: "2026-12-13T10:00:00.000Z",
};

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
  AI_HUB_API_URL: "https://ai-hub.test",
  AI_HUB_SERVICE_TOKEN: "test-service-token",
} as Parameters<typeof handleMissionPlanRequest>[1];

function createRequest(
  body: unknown,
  path = "/api/v1/missions/plan"
) {
  return new Request(`https://angus.test${path}`, {
    method: "POST",
    headers: {
      Authorization: "Bearer test-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

describe("ANGUS API — Préparation des missions", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    provider.generate.mockResolvedValue("plan-json");

    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue(context);

    mocks.getAvailableSkills.mockReturnValue([
      {
        id: "organisation",
        name: "Organisation",
        description: "Organisation des tâches.",
        instructions: "Organiser les tâches.",
        permissions: ["prepare"],
        tools: [],
      },
      {
        id: "gestion-missions",
        name: "Gestion des missions",
        description: "Piloter une mission.",
        instructions: "Gérer les missions.",
        permissions: ["modify"],
        tools: ["mission.step.execute-ai"],
      },
    ]);

    mocks.AIHubProvider.mockImplementation(class {
      id = provider.id;
      model = provider.model;
      generate = provider.generate;
    });

    mocks.parseAIPlannedMission.mockReturnValue({
      status: "ready",
      plan,
    });

    mocks.buildMissionPlanInput.mockReturnValue(missionInput);
    mocks.prepareMission.mockReturnValue(mission);

    mocks.getProject.mockResolvedValue(project);
    mocks.buildAIHubMissionPlanningContext.mockResolvedValue("Services autorisés : Open-Meteo, IGN.");

    mocks.saveMission.mockResolvedValue({
      id: "mission-001",
      status: "saved",
    });
  });

  it("ignore les routes qui ne concernent pas les missions", async () => {
    const response = await handleMissionPlanRequest(
      createRequest({}, "/api/v1/unknown"),
      env
    );

    expect(response).toBeNull();
  });

  it("refuse les méthodes autres que POST", async () => {
    const response = await handleMissionPlanRequest(
      new Request("https://angus.test/api/v1/missions/plan"),
      env
    );

    expect(response?.status).toBe(405);
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
  });

  it("refuse une requête sans authentification", async () => {
    mocks.authenticateRequest.mockResolvedValue(null);

    const response = await handleMissionPlanRequest(
      createRequest({ message: "Organise ma semaine" }),
      env
    );

    expect(response?.status).toBe(401);
    expect(mocks.AIHubProvider).not.toHaveBeenCalled();
  });

  it("refuse un utilisateur sans permission prepare", async () => {
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["read"],
    });

    const response = await handleMissionPlanRequest(
      createRequest({ message: "Organise ma semaine" }),
      env
    );

    expect(response?.status).toBe(403);
    expect(mocks.AIHubProvider).not.toHaveBeenCalled();
  });

  it("refuse un utilisateur sans permission read", async () => {
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["prepare"],
    });

    const response = await handleMissionPlanRequest(
      createRequest({ message: "Organise ma semaine" }),
      env
    );

    expect(response?.status).toBe(403);
    expect(mocks.AIHubProvider).not.toHaveBeenCalled();
  });

  it("refuse un objectif vide ou invalide", async () => {
    const response = await handleMissionPlanRequest(
      createRequest({ message: "   " }),
      env
    );

    expect(response?.status).toBe(400);
    expect(mocks.AIHubProvider).not.toHaveBeenCalled();
  });

  it("refuse une requête trop volumineuse", async () => {
    const response = await handleMissionPlanRequest(
      createRequest({
        message: "A".repeat(41 * 1024),
      }),
      env
    );

    expect(response?.status).toBe(413);
    expect(mocks.AIHubProvider).not.toHaveBeenCalled();
  });

  it("prépare et enregistre une mission sans exécuter ses actions", async () => {
    const response = await handleMissionPlanRequest(
      createRequest({
        message: "Organise ma semaine",
      }),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(201);
    expect(result.status).toBe("success");
    expect(result.metadata.stage).toBe("mission-planned");
    expect(result.metadata.persisted).toBe(true);
    expect(result.metadata.executed).toBe(false);

    expect(result.nextAction).toEqual({
      action: "execute",
      stepId: "step-001",
    });

    expect(result.progress).toEqual(expectedProgress);

    expect(mocks.prepareMission).toHaveBeenCalledWith(
      missionInput,
      context
    );

    expect(mocks.getProject).not.toHaveBeenCalled();

    expect(mocks.saveMission).toHaveBeenCalledWith(
      env.DB,
      identity.userId,
      mission
    );
  });

  it("rattache une mission au projet demandé", async () => {
    const response = await handleMissionPlanRequest(
      createRequest({
        message: "Organise ma semaine",
        projectId: project.id,
      }),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(201);

    expect(mocks.getProject).toHaveBeenCalledWith(
      env.DB,
      identity.userId,
      project.id
    );

    expect(result.mission.projectId).toBe(project.id);

    expect(mocks.saveMission).toHaveBeenCalledWith(
      env.DB,
      identity.userId,
      expect.objectContaining({
        projectId: project.id,
      })
    );
  });

  it("refuse un projet inexistant ou inaccessible", async () => {
    mocks.getProject.mockResolvedValue(null);

    const response = await handleMissionPlanRequest(
      createRequest({
        message: "Organise ma semaine",
        projectId: "project-unknown",
      }),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(404);
    expect(result.code).toBe("PROJECT_NOT_FOUND");
    expect(mocks.AIHubProvider).not.toHaveBeenCalled();
    expect(mocks.prepareMission).not.toHaveBeenCalled();
    expect(mocks.saveMission).not.toHaveBeenCalled();
  });

  it("refuse un identifiant de projet invalide", async () => {
    const response = await handleMissionPlanRequest(
      createRequest({
        message: "Organise ma semaine",
        projectId: "   ",
      }),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(400);
    expect(result.code).toBe("INVALID_PROJECT_ID");
    expect(mocks.getProject).not.toHaveBeenCalled();
    expect(mocks.AIHubProvider).not.toHaveBeenCalled();
  });

  it("signale une indisponibilité lors de la vérification du projet", async () => {
    mocks.getProject.mockRejectedValue(
      new Error("D1 unavailable")
    );

    const response = await handleMissionPlanRequest(
      createRequest({
        message: "Organise ma semaine",
        projectId: project.id,
      }),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(503);
    expect(result.code).toBe("PROJECT_LOOKUP_FAILED");
    expect(mocks.AIHubProvider).not.toHaveBeenCalled();
    expect(mocks.saveMission).not.toHaveBeenCalled();
  });

  it("signale une approbation requise dès la préparation de la mission", async () => {
    const approvalMission = {
      ...mission,
      status: "awaiting_approval",
      steps: mission.steps.map((step) => ({
        ...step,
        status: "awaiting_approval",
      })),
    };

    mocks.prepareMission.mockReturnValue(approvalMission);

    const response = await handleMissionPlanRequest(
      createRequest({
        message: "Organise ma semaine",
      }),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(201);
    expect(result.status).toBe("success");
    expect(result.mission.status).toBe("awaiting_approval");

    expect(result.nextAction).toEqual({
      action: "approval_required",
      stepId: "step-001",
    });

    expect(result.progress).toEqual({
      totalSteps: 1,
      completedSteps: 0,
      readySteps: 0,
      runningSteps: 0,
      awaitingApprovalSteps: 1,
      pendingSteps: 0,
      failedSteps: 0,
      skippedSteps: 0,
      cancelledSteps: 0,
      percentage: 0,
    });

    expect(result.metadata.executed).toBe(false);

    expect(mocks.saveMission).toHaveBeenCalledWith(
      env.DB,
      identity.userId,
      approvalMission
    );
  });

  it("ne transmet au moteur IA que les compétences autorisées", async () => {
    await handleMissionPlanRequest(
      createRequest({
        message: "Organise ma semaine",
      }),
      env
    );

    expect(mocks.getAvailableSkills).toHaveBeenCalledWith(
      context.permissions
    );

    expect(mocks.buildAIHubMissionPlanningContext).toHaveBeenCalledWith(
      "Organise ma semaine",
      env
    );

    expect(provider.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "mission_plan",
        message: expect.stringContaining("Ne demande jamais à l'utilisateur de fournir des sources"),
        webSearchContext: "Services autorisés : Open-Meteo, IGN.",
        skills: expect.arrayContaining([
          expect.objectContaining({
            id: "organisation",
          }),
        ]),
      })
    );
  });

  it("demande exactement quatre phases pour une mission de vidéo courte", async () => {
    mocks.parseAIPlannedMission.mockReturnValue({
      status: "ready",
      plan: {
        ...plan,
        steps: [
          { title: "Préparation et cadrage", description: "Cadrer le sujet.", skillIds: ["organisation"], dependsOn: [] },
          { title: "Recherche documentaire", description: "Rechercher les faits.", skillIds: ["recherche"], dependsOn: [0] },
          { title: "Création du contenu", description: "Écrire le script et le storyboard.", skillIds: ["organisation"], dependsOn: [1] },
          { title: "Vérification finale et livraison", description: "Vérifier et livrer.", skillIds: ["organisation"], dependsOn: [2] },
        ],
      },
    });

    await handleMissionPlanRequest(
      createRequest({
        message: "Créer une vidéo verticale de 60 secondes pour TikTok et Reels sur la disparition de la Lune.",
      }),
      env
    );

    const planningMessage = provider.generate.mock.calls[0][0].message;
    expect(planningMessage).toContain("WORKFLOW VIDÉO COURTE — OBLIGATOIRE");
    expect(planningMessage).toContain("Crée exactement quatre étapes visibles");
    expect(planningMessage).toContain("Recherche documentaire");
    expect(planningMessage).toContain("Création du contenu");
    expect(planningMessage).toContain("Vérification finale et livraison");
    expect(planningMessage).toContain("La phase 4 est l'unique vérification globale finale.");
    expect(planningMessage).toContain("Évite le jargon");
  });

  it("exclut les compétences de modification du plan de mission", async () => {
    await handleMissionPlanRequest(
      createRequest({ message: "Structure une recherche documentaire" }),
      env
    );

    const request = provider.generate.mock.calls[0][0];
    expect(request.skills.map((skill: { id: string }) => skill.id)).toEqual([
      "organisation",
    ]);
  });

  it("demande des précisions sans créer ni enregistrer de mission", async () => {
    mocks.parseAIPlannedMission.mockReturnValue({
      status: "clarification",
      questions: ["Quelle est la date souhaitée ?"],
    });

    const response = await handleMissionPlanRequest(
      createRequest({
        message: "Organise un événement",
      }),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("clarification");
    expect(result.questions).toHaveLength(1);
    expect(mocks.prepareMission).not.toHaveBeenCalled();
    expect(mocks.saveMission).not.toHaveBeenCalled();
  });

  it("refuse un plan IA invalide", async () => {
    mocks.parseAIPlannedMission.mockImplementation(() => {
      throw new Error("Plan invalide");
    });

    const response = await handleMissionPlanRequest(
      createRequest({
        message: "Organise ma semaine",
      }),
      env
    );

    expect(response?.status).toBe(502);
    expect(mocks.prepareMission).not.toHaveBeenCalled();
    expect(mocks.saveMission).not.toHaveBeenCalled();
  });

  it("affiche le diagnostic fournisseur reçu de AI HUB", async () => {
    provider.generate.mockRejectedValue(
      new ProviderError("ai-hub", 502, "groq — openai/gpt-oss-120b — HTTP 429 — rate_limit_exceeded")
    );

    const response = await handleMissionPlanRequest(
      createRequest({ message: "Organise ma semaine" }),
      env
    );
    const result = await response?.json();

    expect(response?.status).toBe(502);
    expect(result.code).toBe("AI_PROVIDER_UNAVAILABLE");
    expect(result.message).toContain("groq");
    expect(result.message).toContain("HTTP 429");
    expect(mocks.prepareMission).not.toHaveBeenCalled();
    expect(mocks.saveMission).not.toHaveBeenCalled();
  });

  it("gère une indisponibilité du moteur IA", async () => {
    provider.generate.mockRejectedValue(
      new Error("Provider unavailable")
    );

    const response = await handleMissionPlanRequest(
      createRequest({
        message: "Organise ma semaine",
      }),
      env
    );

    expect(response?.status).toBe(502);
    expect(mocks.prepareMission).not.toHaveBeenCalled();
    expect(mocks.saveMission).not.toHaveBeenCalled();
  });

  it("signale un échec d'enregistrement sans prétendre que la mission est sauvegardée", async () => {
    mocks.saveMission.mockRejectedValue(
      new Error("D1 unavailable")
    );

    const response = await handleMissionPlanRequest(
      createRequest({
        message: "Organise ma semaine",
      }),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(503);
    expect(result.code).toBe("MISSION_STORAGE_UNAVAILABLE");
    expect(mocks.saveMission).toHaveBeenCalledTimes(1);
  });
});
