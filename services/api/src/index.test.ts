
import { exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import { AIHubProvider } from "./providers/ai-hub.js";
import { createAIHubResearch } from "./ai-hub-research.js";
import { registerMissionStepAIActionHandler } from "./mission-step-ai-action-handler.js";
import {
  handleActionApprovalRequest,
} from "./action-approval-routes.js";
import {
  handleGitHubRepositoryRequest,
} from "./github-repository-routes.js";

vi.mock("./ai-hub-research.js", () => ({ createAIHubResearch: vi.fn() }));

vi.mock("./auth.js", () => ({
  authenticateRequest: vi.fn(),
}));

vi.mock("./context.js", () => ({
  buildAuthenticatedContext: vi.fn(),
}));

vi.mock("./providers/ai-hub.js", () => ({
  AIHubProvider: vi.fn(class {
    id = "ai-hub";
    model = "managed-by-ai-hub";
    generate = vi.fn().mockResolvedValue("Réponse de test");
  }),
}));

vi.mock("./action-execution-route.js", () => ({
  handleActionExecutionRequest: vi.fn(
    async (request: Request) => {
      const pathname = new URL(request.url).pathname;

      if (
        request.method === "POST" &&
        /^\/api\/v1\/action-approvals\/[^/]+\/execute$/.test(pathname)
      ) {
        return new Response(null, { status: 204 });
      }

      return null;
    }
  ),
}));

vi.mock("./mission-step-ai-action-handler.js", () => ({
  registerMissionStepAIActionHandler: vi.fn(),
}));

vi.mock("./action-approval-routes.js", () => ({
  handleActionApprovalRequest: vi.fn().mockResolvedValue(null),
}));

vi.mock("./github-repository-routes.js", () => ({
  handleGitHubRepositoryRequest: vi.fn().mockResolvedValue(null),
}));

vi.mock("./conversation-store.js", () => ({
  getConversationHistory: vi.fn().mockResolvedValue([]),
  saveConversationMessage: vi.fn().mockResolvedValue(undefined),
}));

const mockedAuthenticate = vi.mocked(authenticateRequest);
const mockedBuildContext = vi.mocked(buildAuthenticatedContext);
const mockedApprovalHandler = vi.mocked(
  handleActionApprovalRequest
);

const validIdentity = {
  userId: "user-001",
  issuer: "https://securetoken.google.com/angus-project",
  authenticatedAt: "2026-12-11T00:00:00.000Z",
};

const validContext = {
  identity: validIdentity,
  permissions: ["read"] as const,
};

describe("ANGUS API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("autorise GET et POST pour les approbations en CORS", async () => {
    const response = await exports.default.fetch(
      new Request(
        "https://angus.local/api/v1/action-approvals",
        {
          method: "OPTIONS",
          headers: {
            Origin: "https://gregory-bot-dot.github.io",
          },
        }
      )
    );

    expect(response.status).toBe(204);
    expect(
      response.headers.get("Access-Control-Allow-Methods")
    ).toBe("GET, POST, OPTIONS");
  });

  it("autorise GET pour la découverte GitHub en CORS", async () => {
    const response = await exports.default.fetch(
      new Request(
        "https://angus.local/api/v1/github/repositories",
        {
          method: "OPTIONS",
          headers: {
            Origin: "https://gregory-bot-dot.github.io",
          },
        }
      )
    );

    expect(response.status).toBe(204);
    expect(
      response.headers.get("Access-Control-Allow-Methods")
    ).toBe("GET, OPTIONS");
  });

  it("transmet la route de découverte GitHub au gestionnaire", async () => {
    vi.mocked(handleGitHubRepositoryRequest)
      .mockResolvedValueOnce(
        new Response(null, { status: 204 })
      );

    const response = await exports.default.fetch(
      new Request(
        "https://angus.local/api/v1/github/repositories",
        {
          method: "GET",
          headers: {
            Origin: "https://gregory-bot-dot.github.io",
          },
        }
      )
    );

    expect(response.status).toBe(204);
    expect(handleGitHubRepositoryRequest).toHaveBeenCalledOnce();
  });

  it("autorise POST pour la préparation des missions en CORS", async () => {
    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/missions/plan", {
        method: "OPTIONS",
        headers: { Origin: "https://gregory-bot-dot.github.io" },
      })
    );
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Methods")).toBe("POST, OPTIONS");
  });

  it("répond au contrôle de santé sans authentification", async () => {
    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/health")
    );
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.status).toBe("success");
    expect(data.service).toBe("ANGUS API");
    expect(data.version).toBe("v1");
    expect(mockedAuthenticate).not.toHaveBeenCalled();
  });

  it("refuse une demande sans authentification", async () => {
    mockedAuthenticate.mockResolvedValue(null);

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Bonjour ANGUS" }),
      })
    );

    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.code).toBe("UNAUTHORIZED");
  });

  it("transmet au CORE une demande avec permission read", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockResolvedValue(validContext);

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Bonjour ANGUS" }),
      })
    );

    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.status).toBe("success");
    expect(data.metadata.userId).toBe("user-001");
    expect(mockedBuildContext).toHaveBeenCalled();
  });

  it("transmet uniquement les compétences autorisées au fournisseur IA", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockResolvedValue(validContext);

    const generate = vi.fn().mockResolvedValue("Réponse de test");

    vi.mocked(AIHubProvider).mockImplementation(class {
      id = "test-provider";
      model = "test-model";
      generate = generate;
    });

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Recherche puis rédige un document",
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(generate).toHaveBeenCalledOnce();

    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({
        skills: expect.arrayContaining([
          expect.objectContaining({ id: "recherche" }),
        ]),
      })
    );

    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({
        skills: expect.not.arrayContaining([
          expect.objectContaining({ id: "redaction" }),
        ]),
      })
    );
  });
  it("transmet les images au fournisseur IA en mode analyse d'image", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockResolvedValue(validContext);

    const generate = vi.fn().mockResolvedValue("Analyse de l'image");

    vi.mocked(AIHubProvider).mockImplementation(class {
      id = "test-provider";
      model = "test-model";
      generate = generate;
    });

    const image = {
      mimeType: "image/png",
      data: "aGVsbG8=",
      name: "photo.png",
    };

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Décris cette photo",
          images: [image],
        }),
      })
    );

    expect(response.status).toBe(200);

    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "image_analysis",
        images: [image],
      })
    );
  });
  it("bloque la rédaction quelle que soit la formulation sans permission prepare", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockResolvedValue(validContext);

    for (const message of [
      "Rédige un document",
      "Écris un courriel",
      "Prépare une lettre",
      "Crée un texte",
    ]) {
      const generate = vi.fn().mockResolvedValue("Réponse de test");

      vi.mocked(AIHubProvider).mockImplementation(class {
      id = "test-provider";
      model = "test-model";
      generate = generate;
    });

      const response = await exports.default.fetch(
        new Request("https://angus.local/api/v1/requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message }),
        })
      );

      expect(response.status).toBe(200);
      expect(generate).toHaveBeenCalledWith(
        expect.objectContaining({
          skills: expect.not.arrayContaining([
            expect.objectContaining({ id: "redaction" }),
          ]),
        })
      );
    }
  });

  it("refuse une demande sans permission read", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockResolvedValue({
      identity: validIdentity,
      permissions: [],
    });

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Bonjour ANGUS" }),
      })
    );

    const data = await response.json();

    expect(response.status).toBe(403);
    expect(data.code).toBe("FORBIDDEN");
  });

  it("refuse l'accès si D1 est indisponible", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockRejectedValue(
      new Error("D1 indisponible")
    );

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Bonjour ANGUS" }),
      })
    );

    const data = await response.json();

    expect(response.status).toBe(503);
    expect(data.code).toBe("PERMISSIONS_UNAVAILABLE");
  });

  it("refuse un message vide", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "   " }),
      })
    );

    expect(response.status).toBe(400);
    expect(mockedBuildContext).not.toHaveBeenCalled();
  });

  it("refuse un corps JSON invalide", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{invalid-json",
      })
    );

    expect(response.status).toBe(400);
  });

  it("refuse un corps de requête supérieur à 8 Mo", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "A".repeat(8_000_001),
        }),
      })
    );

    const data = await response.json();

    expect(response.status).toBe(413);
    expect(data.code).toBe("INVALID_REQUEST");
  });

  it("refuse une route inconnue", async () => {
    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/unknown")
    );

    expect(response.status).toBe(404);
  });

  it("refuse une mauvaise méthode HTTP", async () => {
    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/health", {
        method: "POST",
      })
    );

    expect(response.status).toBe(404);
  });

  it("transforme une proposition autorisée en demande d'approbation sans exécution", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockResolvedValue({
      identity: validIdentity,
      permissions: ["read", "modify"],
    });

    const generate = vi.fn().mockResolvedValue(
      `ANGUS_ACTION_PROPOSAL
{
  "type": "action_proposal",
  "toolId": "mission.pause",
  "payload": {
    "missionId": "mission-001",
    "expectedStatus": "running"
  },
  "explanation": "Mettre la mission en pause."
}`
    );

    vi.mocked(AIHubProvider).mockImplementation(class {
      id = "test-provider";
      model = "test-model";
      generate = generate;
    });

    let capturedApprovalBody: unknown;

    mockedApprovalHandler.mockImplementation(
      async (request) => {
        capturedApprovalBody = await request.json();

        return Response.json(
          {
            status: "success",
            approval: {
              approval_id: "approval-001",
              status: "pending",
            },
          },
          { status: 201 }
        );
      }
    );

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer test-token",
        },
        body: JSON.stringify({
          message: "mettre en pause",
        }),
      })
    );

    const data = await response.json();

    expect(mockedApprovalHandler).toHaveBeenCalledOnce();
    expect(response.status).toBe(200);
    expect(data.message).toBe("Mettre la mission en pause.");
    expect(data.metadata.actionProposal.status)
      .toBe("pending_approval");

    const approvalRequest =
      mockedApprovalHandler.mock.calls[0][0];

    expect(approvalRequest.method).toBe("POST");
    expect(
      approvalRequest.headers.get("Authorization")
    ).toBe("Bearer test-token");

    expect(capturedApprovalBody).toEqual({
      toolId: "mission.pause",
      payload: {
        missionId: "mission-001",
        expectedStatus: "running",
      },
    });
  });

  it("propose une modification GitHub et attend l'approbation sans écrire", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockResolvedValue({
      identity: validIdentity,
      permissions: ["read", "modify"],
    });

    const generate = vi.fn().mockImplementation(async (request) => {
      expect(request.tools).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: "github.file.update",
          }),
        ])
      );

      return `ANGUS_ACTION_PROPOSAL
{
  "type": "action_proposal",
  "toolId": "github.file.update",
  "payload": {
    "path": "docs/TEST.md",
    "content": "# Test ANGUS",
    "commitMessage": "Test modification proposee"
  },
  "explanation": "Je propose cette modification."
}`;
    });

    vi.mocked(AIHubProvider).mockImplementation(class {
      id = "test-provider";
      model = "test-model";
      generate = generate;
    });

    let capturedApprovalBody: unknown;

    mockedApprovalHandler.mockImplementation(
      async (request) => {
        capturedApprovalBody = await request.json();

        return Response.json(
          {
            status: "success",
            approval: {
              approval_id: "approval-github-001",
              status: "pending",
            },
          },
          { status: 201 }
        );
      }
    );

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer test-token",
        },
        body: JSON.stringify({
          message: "Modifier un fichier dans le dépôt GitHub ANGUS",
        }),
      })
    );

    const data = await response.json();

    expect(response.status).toBe(200);
    expect(generate).toHaveBeenCalledOnce();
    expect(data.metadata.actionProposal.status)
      .toBe("pending_approval");

    expect(capturedApprovalBody).toEqual({
      toolId: "github.file.update",
      payload: {
        path: "docs/TEST.md",
        content: "# Test ANGUS",
        commitMessage: "Test modification proposee",
      },
    });

    expect(mockedApprovalHandler).toHaveBeenCalledOnce();
  });

  it("refuse une proposition utilisant un outil non autorisé", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockResolvedValue({
      identity: validIdentity,
      permissions: ["read", "modify"],
    });

    const generate = vi.fn().mockResolvedValue(
      `ANGUS_ACTION_PROPOSAL
{
  "type": "action_proposal",
  "toolId": "calendar.create",
  "payload": {
    "title": "Événement non autorisé"
  }
}`
    );

    vi.mocked(AIHubProvider).mockImplementation(class {
      id = "test-provider";
      model = "test-model";
      generate = generate;
    });

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer test-token",
        },
        body: JSON.stringify({
          message: "mettre en pause",
        }),
      })
    );

    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.metadata.actionProposal.status)
      .toBe("rejected");
    expect(data.metadata.actionProposal.reason)
      .toBe("tool_not_authorized");
    expect(mockedApprovalHandler).not.toHaveBeenCalled();
  });

  it("confie le routage Groq/OpenRouter au gestionnaire central AI HUB", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockResolvedValue(validContext);

    const generate = vi.fn().mockResolvedValue("Réponse gérée par AI HUB");
    vi.mocked(AIHubProvider).mockImplementation(class {
      id = "ai-hub";
      model = "managed-by-ai-hub";
      generate = generate;
    });

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer test-token" },
        body: JSON.stringify({ message: "Bonjour ANGUS" }),
      })
    );

    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.message).toBe("Réponse gérée par AI HUB");
    expect(data.metadata.provider).toBe("ai-hub");
    expect(data.metadata.model).toBe("managed-by-ai-hub");
    expect(generate).toHaveBeenCalledOnce();
  });

  it("enregistre le gestionnaire IA approuvé via AI HUB", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);

    const provider = {
      id: "ai-hub",
      model: "managed-by-ai-hub",
      generate: vi.fn().mockResolvedValue("Résultat"),
    };

    vi.mocked(AIHubProvider).mockImplementation(class {
      id = provider.id;
      model = provider.model;
      generate = provider.generate;
    });

    const response = await exports.default.fetch(
      new Request(
        "https://angus.local/api/v1/action-approvals/approval-001/execute",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer test-token",
          },
        }
      )
    );

    expect(response.status).toBe(204);

    expect(AIHubProvider).toHaveBeenCalledWith(
      expect.anything(),
      validIdentity.userId
    );

    expect(registerMissionStepAIActionHandler).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      provider,
      null
    );
  });

  it("n'enregistre pas le gestionnaire IA si la connexion AI HUB est absente", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);

    vi.mocked(AIHubProvider).mockImplementation(class {
      constructor() {
        throw new Error("Connexion AI HUB absente");
      }
    });

    const response = await exports.default.fetch(
      new Request(
        "https://angus.local/api/v1/action-approvals/approval-001/execute",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer test-token",
          },
        }
      )
    );

    expect(response.status).toBe(204);
    expect(AIHubProvider).toHaveBeenCalledOnce();

    expect(registerMissionStepAIActionHandler).not.toHaveBeenCalled();
  });
  it("autorise POST pour les réponses de clarification des missions en CORS", async () => {
    const response = await exports.default.fetch(
      new Request(
        "https://angus.local/api/v1/missions/mission-001/steps/step-001/answer",
        {
          method: "OPTIONS",
          headers: { Origin: "https://gregory-bot-dot.github.io" },
        }
      )
    );
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Methods")).toBe("POST, OPTIONS");
  });


  it("supports Flash without tools or external search, preserving existing Assistant defaults", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockResolvedValue({ identity: validIdentity, permissions: ["read", "modify"] });
    const generate = vi.fn().mockResolvedValue("Réponse courte.");
    vi.mocked(AIHubProvider).mockImplementation(class {
      id = "test-provider";
      model = "test-model";
      generate = generate;
    });
    const response = await exports.default.fetch(new Request("https://angus.local/api/v1/requests", {
      method: "POST",
      body: JSON.stringify({ message: "Cherche sur internet aujourd’hui", workMode: "flash" }),
    }));
    expect(response.status).toBe(200);
    expect(generate).toHaveBeenCalledOnce();
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringContaining("Mode Flash"),
      skills: [], tools: [], webSearchContext: "",
    }));
    expect(createAIHubResearch).not.toHaveBeenCalled();
    expect((await response.json()).metadata.workMode).toBe("flash");
  });

  it("forces explicit research via AI HUB and attaches actual source links", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockResolvedValue(validContext);
    const generate = vi.fn().mockResolvedValue("Synthèse [Source 1].");
    vi.mocked(AIHubProvider).mockImplementation(class {
      id = "test-provider";
      model = "test-model";
      generate = generate;
    });
    const source = { title: "Source officielle", url: "https://example.org/article", content: "Faits documentés", publishedDate: null, score: 0.9 };
    const search = vi.fn().mockResolvedValue([source, {...source, url:"javascript:alert(1)"}]);
    vi.mocked(createAIHubResearch).mockReturnValue({ search, enrich: vi.fn() });
    const response = await exports.default.fetch(new Request("https://angus.local/api/v1/requests", {
      method: "POST",
      body: JSON.stringify({ message: "Les marées", workMode: "research" }),
    }));
    expect(response.status).toBe(200);
    expect(search).toHaveBeenCalledExactlyOnceWith("Les marées");
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({tools: [], webSearchContext: expect.stringContaining(source.url)}));
    const data = await response.json();
    expect(data.metadata.researchSources).toEqual([{title:source.title,url:source.url,publishedDate:null}]);
    expect(data.message).toContain(source.url);
    expect(data.message).not.toContain("javascript:");
  });

  it("does not spend generation tokens if explicit research fails", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    mockedBuildContext.mockResolvedValue(validContext);
    const generate = vi.fn();
    vi.mocked(AIHubProvider).mockImplementation(class {
      id = "test-provider"; model = "test-model"; generate = generate;
    });
    vi.mocked(createAIHubResearch).mockReturnValue({search: vi.fn().mockRejectedValue(new Error("quota")), enrich: vi.fn()});
    const response = await exports.default.fetch(new Request("https://angus.local/api/v1/requests", {
      method: "POST",
      body: JSON.stringify({message: "Les marées", workMode: "research"}),
    }));
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("RESEARCH_UNAVAILABLE");
    expect(generate).not.toHaveBeenCalled();
  });

  it("rejects unknown modes rather than accidentally starting a mission", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);
    const response = await exports.default.fetch(new Request("https://angus.local/api/v1/requests", {
      method: "POST",
      body: JSON.stringify({message:"Objectif", workMode:"mission"}),
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("INVALID_WORK_MODE");
  });

});
