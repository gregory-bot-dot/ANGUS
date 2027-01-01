
import { describe, expect, it, vi } from "vitest";
import type { Mission } from "../../../packages/contracts/src/index.js";
import {
  executeMissionStepWithAI,
  type MissionStepAIExecutionDatabase,
} from "./mission-step-ai-executor.js";
import type { AIProvider } from "./providers/types.js";
import { ProviderError } from "./providers/provider-error.js";

function createMission(
  overrides: {
    status?: Mission["status"];
    stepStatus?: Mission["steps"][number]["status"];
    permissions?: Mission["steps"][number]["requiredPermissions"];
    toolIds?: string[];
    dependsOn?: string[];
    dependencyStatus?: Mission["steps"][number]["status"];
  } = {}
): Mission {
  const missionId = "mission-ai-001";

  const steps: Mission["steps"] = [
    {
      id: "step-001",
      missionId,
      title: "Analyser la demande",
      description: "Produire une analyse structurée.",
      status: overrides.stepStatus ?? "ready",
      skillIds: [],
      toolIds: overrides.toolIds ?? [],
      requiredPermissions: overrides.permissions ?? ["prepare"],
      dependsOn: overrides.dependsOn ?? [],
    },
  ];

  if (overrides.dependsOn?.length) {
    steps.push({
      id: "step-dependency",
      missionId,
      title: "Étape préalable",
      description: "Dépendance de test.",
      status: overrides.dependencyStatus ?? "pending",
      skillIds: [],
      toolIds: [],
      requiredPermissions: ["prepare"],
      dependsOn: [],
    });
  }

  return {
    id: missionId,
    userId: "user-ai-001",
    title: "Mission IA de test",
    objective: "Tester l'exécution intelligente.",
    status: overrides.status ?? "planned",
    createdAt: "2026-12-14T00:00:00.000Z",
    updatedAt: "2026-12-14T00:00:00.000Z",
    steps,
  };
}

function createDatabase(initialMission = createMission()) {
  let storedMission = JSON.stringify(initialMission);

  const events: Array<Record<string, unknown>> = [];

  const database = {
    prepare: vi.fn((query: string) => {
      const statement = {
        query,
        values: [] as unknown[],

        bind(...values: unknown[]) {
          statement.values = values;
          return statement;
        },

        async all<T>() {
          if (query.includes("SELECT mission_data")) {
            const mission = JSON.parse(storedMission) as Mission;

            if (
              mission.id !== statement.values[0] ||
              mission.userId !== statement.values[1]
            ) {
              return { results: [] as T[] };
            }

            return {
              results: [
                { mission_data: storedMission },
              ] as T[],
            };
          }

          return { results: [] as T[] };
        },
      };

      return statement;
    }),

    batch: vi.fn(async (statements: any[]) => {
      const update = statements[0];
      const event = statements[1];

      const [
        newMissionData,
        newStatus,
        updatedAt,
        completedAt,
        missionId,
        userId,
        expectedData,
      ] = update.values;

      const currentMission = JSON.parse(storedMission) as Mission;

      const canUpdate =
        currentMission.id === missionId &&
        currentMission.userId === userId &&
        storedMission === expectedData;

      if (!canUpdate) {
        return [
          { meta: { changes: 0 } },
          { meta: { changes: 0 } },
        ];
      }

      storedMission = String(newMissionData);

      events.push({
        id: event.values[0],
        mission_id: event.values[1],
        step_id: event.values[2],
        user_id: event.values[3],
        actor_user_id: event.values[4],
        event_type: event.values[5],
        from_status: event.values[6],
        to_status: event.values[7],
        created_at: event.values[8],
      });

      return [
        { meta: { changes: 1 } },
        { meta: { changes: 1 } },
      ];
    }),
  };

  return {
    database: database as unknown as MissionStepAIExecutionDatabase,
    events,
    getMission: () => JSON.parse(storedMission) as Mission,
  };
}

function createProvider(
  id: string,
  model: string,
  generate: AIProvider["generate"]
): AIProvider {
  return {
    id,
    model,
    generate,
  };
}

const input = {
  missionId: "mission-ai-001",
  stepId: "step-001",
  userId: "user-ai-001",
  permissions: ["read", "prepare"] as const,
};

describe("ANGUS — Mission step AI executor", () => {
  it("utilise les coordonnées IGN déjà fournies sans demander de précisions", async () => {
    const mock = createDatabase(
      createMission({
        status: "running",
        stepStatus: "running",
      })
    );
    const serviceContext = [
      "PREUVE DE GÉOCODAGE — SOURCE EXCLUSIVE GÉOPLATEFORME IGN (index=address), requête « Rennes » :",
      JSON.stringify({ results: [{ latitude: 48.1113, longitude: -1.6800 }] }),
    ].join("\\n");
    const loadAIHubServiceContext = vi.fn().mockResolvedValue(serviceContext);
    const provider = createProvider(
      "groq",
      "mission-model",
      vi.fn()
        .mockResolvedValueOnce("Rennes : latitude 48.1113, longitude -1.6800. Source : Géoplateforme IGN (index=address).")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "Les coordonnées correspondent à la réponse IGN fournie.",
        }))
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      {
        ...input,
        preparationOnly: true,
        reserved: true,
        verifyResult: true,
        loadAIHubServiceContext,
      },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: { content: expect.stringContaining("48.1113"), verification: { status: "passed" } },
    });
    const executionPrompt = provider.generate.mock.calls[0][0].message;
    expect(executionPrompt).toContain(serviceContext);
    expect(executionPrompt).toContain("Ne demande jamais à l'utilisateur de fournir une donnée déjà présente");
    expect(executionPrompt).toContain("RÈGLE GÉOCODAGE IGN");
    expect(executionPrompt).toContain("index=address");
    expect(mock.getMission().steps[0].status).toBe("completed");
  });

  it("exécute une étape et enregistre son résultat", async () => {
    const mock = createDatabase();

    const provider = createProvider(
      "groq",
      "openai/gpt-oss-120b",
      vi.fn().mockResolvedValue(
        "Analyse terminée avec succès."
      )
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      input,
      provider
    );

    expect(result).toEqual({
      status: "completed",
      missionId: input.missionId,
      stepId: input.stepId,
      result: {
        content: "Analyse terminée avec succès.",
        provider: "groq",        model: "openai/gpt-oss-120b",
      },
    });

    expect(provider.generate).toHaveBeenCalledTimes(1);

    const mission = mock.getMission();

    expect(mission.steps[0].status).toBe("completed");

    expect(mission.steps[0].result).toEqual({
      content: "Analyse terminée avec succès.",
      provider: "groq",
      model: "openai/gpt-oss-120b",
    });

    expect(mock.events).toHaveLength(2);
    expect(mock.events[0].event_type).toBe("started");
    expect(mock.events[1].event_type).toBe("completed");
  });

  it("utilise les données AI Hub et les transmet au vérificateur sans lancer Tavily", async () => {
    const mock = createDatabase(
      createMission({
        status: "running",
        stepStatus: "running",
        toolIds: ["web.search"],
      })
    );
    const serviceContext = "DONNÉES MÉTÉO OPEN-METEO : température minimale 7 °C, maximale 12 °C.";
    const loadAIHubServiceContext = vi.fn().mockResolvedValue(serviceContext);
    const searchWeb = vi.fn();
    const provider = createProvider(
      "groq",
      "mission-model",
      vi.fn()
        .mockResolvedValueOnce("Prévision : minimum 7 °C, maximum 12 °C. Source : Open-Meteo.")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "Les valeurs correspondent aux données API fournies.",
        }))
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      {
        ...input,
        preparationOnly: true,
        reserved: true,
        verifyResult: true,
        loadAIHubServiceContext,
        searchWeb,
      },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: { verification: { status: "passed" } },
    });
    expect(loadAIHubServiceContext).toHaveBeenCalledTimes(1);
    expect(loadAIHubServiceContext).toHaveBeenCalledWith(
      expect.stringContaining("Tester l'exécution intelligente.")
    );
    expect(searchWeb).not.toHaveBeenCalled();
    expect(provider.generate).toHaveBeenCalledTimes(2);
    expect(provider.generate.mock.calls[0][0].message).toContain(serviceContext);
    expect(provider.generate.mock.calls[0][0].message).toContain("https://open-meteo.com/");
    expect(provider.generate.mock.calls[1][0].message).toContain(serviceContext);
    expect(provider.generate.mock.calls[1][0].message).toContain("N’exige pas de marqueur [Source n]");
  });

  it("exécute une étape déjà réservée sans la démarrer une seconde fois", async () => {
    const mock = createDatabase(
      createMission({
        status: "running",
        stepStatus: "running",
      })
    );
    const provider = createProvider(
      "groq",
      "reserved-model",
      vi.fn()
        .mockResolvedValueOnce("Résultat de l'étape réservée.")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "Résultat conforme à la consigne.",
        }))
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      {
        ...input,
        preparationOnly: true,
        reserved: true,
        verifyResult: true,
      },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: {
        content: "Résultat de l'étape réservée.",
        verification: { status: "passed", agentId: "verifier" },
      },
    });
    expect(mock.getMission().steps[0].status).toBe("completed");
    expect(mock.events).toHaveLength(1);
    expect(mock.events[0].event_type).toBe("completed");
    expect(provider.generate).toHaveBeenCalledTimes(2);
  });

  it("refuse une réservation qui n'est pas en cours ou qui sort du mode préparation", async () => {
    const mock = createDatabase();
    const provider = createProvider(
      "groq",
      "reserved-model",
      vi.fn().mockResolvedValue("Ne doit pas être appelé.")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, reserved: true },
      provider
    );

    expect(result).toMatchObject({ status: "not_ready" });
    expect(provider.generate).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
    expect(mock.getMission().steps[0].status).toBe("ready");
  });

  it("refuse une étape sensible même si elle est présentée comme réservée", async () => {
    const mock = createDatabase(
      createMission({
        status: "running",
        stepStatus: "running",
        permissions: ["sensitive"],
      })
    );
    const provider = createProvider(
      "groq",
      "reserved-model",
      vi.fn().mockResolvedValue("Ne doit pas être appelé.")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      {
        ...input,
        permissions: ["read", "prepare", "sensitive"],
        preparationOnly: true,
        reserved: true,
      },
      provider
    );

    expect(result).toMatchObject({ status: "not_ready" });
    expect(provider.generate).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
    expect(mock.getMission().steps[0].status).toBe("running");
  });

  it("utilise le fournisseur de secours après une erreur éligible", async () => {
    const mock = createDatabase();

    const primary = createProvider(
      "groq",
      "primary-model",
      vi.fn().mockRejectedValue(
        new ProviderError("groq", 500)
      )
    );

    const fallback = createProvider(
      "openrouter",
      "fallback-model",
      vi.fn().mockResolvedValue(
        "Résultat obtenu avec le secours."
      )
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      input,
      primary,
      fallback
    );

    expect(result).toMatchObject({
      status: "completed",
      result: {
        content: "Résultat obtenu avec le secours.",
        provider: "openrouter",
        model: "fallback-model",
      },
    });

    expect(primary.generate).toHaveBeenCalledTimes(1);
    expect(fallback.generate).toHaveBeenCalledTimes(1);

    expect(mock.getMission().steps[0].status).toBe("completed");
  });

  it("enregistre l'échec si le fournisseur principal et le secours échouent", async () => {
    const mock = createDatabase();

    const primary = createProvider(
      "groq",
      "primary-model",
      vi.fn().mockRejectedValue(
        new ProviderError("groq", 500)
      )
    );

    const fallback = createProvider(
      "openrouter",
      "fallback-model",
      vi.fn().mockRejectedValue(
        new Error("Service indisponible")
      )
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      input,
      primary,
      fallback
    );

    expect(result).toMatchObject({
      status: "failed",
      missionId: input.missionId,
      stepId: input.stepId,
    });

    expect(mock.getMission().steps[0].status).toBe("failed");

    expect(mock.getMission().steps[0].error).toBe(
      "Echec de generation chez le fournisseur IA openrouter (erreur non classee)."
    );

    expect(mock.events).toHaveLength(2);
    expect(mock.events[0].event_type).toBe("started");
    expect(mock.events[1].event_type).toBe("failed");
  });

  it("bloque une étape si les permissions sont insuffisantes", async () => {    const mock = createDatabase();

    const provider = createProvider(
      "groq",
      "test-model",
      vi.fn().mockResolvedValue("Résultat")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      {
        ...input,
        permissions: ["read"],
      },
      provider
    );

    expect(result.status).toBe("not_ready");

    expect(provider.generate).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);

    expect(mock.getMission().steps[0].status).toBe("ready");
  });

  it.each(["modify", "sensitive"] as const)(
    "refuse l'exécution directe d'une étape %s sans approbation consommée",
    async (permission) => {
      const mock = createDatabase(
        createMission({
          permissions: [permission],
        })
      );

      const provider = createProvider(
        "groq",
        "test-model",
        vi.fn().mockResolvedValue("Résultat")
      );

      const result = await executeMissionStepWithAI(
        mock.database,
        {
          ...input,
          permissions: [
            "read",
            "prepare",
            "modify",
            "sensitive",
          ],
        },
        provider
      );

      expect(result).toMatchObject({
        status: "not_ready",
        reason: "Une approbation explicite doit être consommée avant cette exécution.",
      });

      expect(provider.generate).not.toHaveBeenCalled();
      expect(mock.events).toHaveLength(0);
      expect(mock.getMission().steps[0].status).toBe("ready");
    }
  );

  it.each([{}, true, "fake-approval-proof"])(
    "rejette une fausse preuve d'approbation : %s",
    async (forgedProof) => {
      const mock = createDatabase();

      const provider = createProvider(
        "groq",
        "test-model",
        vi.fn().mockResolvedValue("Résultat")
      );

      await expect(
        executeMissionStepWithAI(
          mock.database,
          {
            ...input,
            approvalProof: forgedProof as never,
          },
          provider
        )
      ).rejects.toThrow("Contexte d'exécution invalide.");

      expect(mock.database.prepare).not.toHaveBeenCalled();
      expect(provider.generate).not.toHaveBeenCalled();
      expect(mock.events).toHaveLength(0);
    }
  );

  it("exécute la recherche Web déclarée et transmet les sources à l'agent", async () => {
    const mock = createDatabase(
      createMission({ toolIds: ["web.search"] })
    );
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn().mockResolvedValue("Synthèse fondée sur les sources. [Source 1]")
    );
    const searchWeb = vi.fn().mockResolvedValue([
      {
        title: "Documentation officielle",
        url: "https://example.com/docs",
        content: "Information vérifiée issue de la documentation.",
        score: 0.98,
        publishedDate: "2026-12-20",
      },
    ]);

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: {
        content: "Synthèse fondée sur les sources. [Source 1] https://example.com/docs",
      },
    });
    expect(searchWeb).toHaveBeenCalled();
    expect(searchWeb.mock.calls[0]?.[0]).toContain("Analyser la demande");
    expect(provider.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("[Source 1]"),
      }),
    );
    expect(provider.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining(
          "Cite chaque source Web uniquement avec sa référence exacte"
        ),
      })
    );
    expect(mock.getMission().steps[0].status).toBe("completed");
  });


  it("définit les critères sans effectuer de recherche ni classer des pages non consultées", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.steps[0].title = "Définir les critères de sélection des sources";
    mission.steps[0].description = "Établir les critères pour identifier des sources scientifiques officielles qui expliquent le rôle de la Lune dans les marées.";
    mission.steps[0].skillIds = ["recherche"];
    const mock = createDatabase(mission);
    const provider = createProvider("groq", "research-model", vi.fn()
      .mockResolvedValueOnce("Autorité réelle, pertinence, traçabilité, accès et rigueur.")
      .mockResolvedValueOnce(JSON.stringify({ verdict: "pass", feedback: "Critères adaptés." })));
    const searchWeb = vi.fn().mockRejectedValue(new Error("Ne doit pas être appelé"));
    const loadAIHubServiceContext = vi.fn().mockRejectedValue(new Error("Ne doit pas être appelé"));
    const result = await executeMissionStepWithAI(mock.database, { ...input, searchWeb, loadAIHubServiceContext, verifyResult: true }, provider);
    expect(result).toMatchObject({ status: "completed", result: { verification: { status: "passed" } } });
    expect(searchWeb).not.toHaveBeenCalled();
    expect(loadAIHubServiceContext).not.toHaveBeenCalled();
    expect(provider.generate.mock.calls[0][0].message).toContain("PRÉPARATION DES CRITÈRES UNIQUEMENT");
    expect(provider.generate.mock.calls[1][0].message).toContain("sans exiger de citations");
  });

  it("collecte les URLs institutionnelles exactes de Tavily sans génération redondante et rejette les domaines imposteurs", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.title = "Recherche de deux sources scientifiques officielles sur le rôle de la Lune dans les marées";
    mission.objective = "Identifier, consulter et résumer deux sources scientifiques officielles expliquant le rôle de la Lune dans les marées.";
    mission.steps[0].title = "Effectuer la recherche web";
    mission.steps[0].description = 'Utiliser le service Tavily pour rechercher des pages correspondant aux critères avec la requête appropriée (ex. "Moon tidal forces scientific source").';
    const mock = createDatabase(mission);
    const provider = createProvider("groq", "research-model", vi.fn().mockResolvedValue(JSON.stringify({ verdict: "pass", feedback: "Liens pertinents." })));
    const searchWeb = vi.fn().mockResolvedValue([
      { title: "NOAA tides", url: "https://oceanservice.noaa.gov/test-tides", content: "Moon and tides", score: 0.9, publishedDate: null },
      { title: "SHOM marées", url: "https://shom.fr/test-marees", content: "Lune et marées", score: 0.9, publishedDate: null },
      { title: "Faux SHOM", url: "https://www.pleine-lune.org/pleine-lune-marees", content: "Mention SHOM", score: 0.99, publishedDate: null },
      { title: "Faux NOAA", url: "https://noaa.gov.example.com/tides", content: "Domain imposteur", score: 0.99, publishedDate: null },
    ]);
    const result = await executeMissionStepWithAI(mock.database, { ...input, searchWeb, verifyResult: true }, provider);
    expect(result).toMatchObject({ status: "completed", result: { provider: "tavily", model: "search", verification: { status: "passed" } } });
    const output = JSON.stringify(result);
    expect(output).toContain("[Source 1] https://oceanservice.noaa.gov/test-tides");
    expect(output).toContain("[Source 2] https://shom.fr/test-marees");
    expect(output).not.toContain("pleine-lune.org");
    expect(output).not.toContain("noaa.gov.example.com");
    expect(searchWeb).toHaveBeenCalledTimes(2);
    expect(searchWeb.mock.calls[0][1]).toEqual({ includeDomains: ["noaa.gov", "nasa.gov"] });
    expect(searchWeb.mock.calls[1][1]).toEqual({ includeDomains: ["shom.fr", "obspm.fr", "imcce.fr", "cnrs.fr"] });
    expect(provider.generate).not.toHaveBeenCalled();
    expect(result).toMatchObject({ result: { verification: { provider: "angus", model: "deterministic-link-check" } } });
  });

  it("prépare les requêtes sans appeler le registre ni Tavily et sans exiger de citations", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.title = "Recherche de deux sources scientifiques officielles sur le rôle de la Lune dans les marées";
    mission.objective = "Identifier, consulter et résumer deux sources scientifiques officielles.";
    mission.steps[0].title = "Formuler les requêtes de recherche";
    mission.steps[0].description = 'Déterminer les termes de recherche pertinents (ex. "Moon tidal forces official scientific source", "NASA lunar tides") afin de cibler des documents scientifiques officiels.';
    mission.steps[0].skillIds = ["recherche"];
    const mock = createDatabase(mission);
    const provider = createProvider("groq", "research-model", vi.fn()
      .mockResolvedValueOnce("- Moon tidal forces site:noaa.gov\n- NASA lunar tides")
      .mockResolvedValueOnce(JSON.stringify({ verdict: "pass", feedback: "Requêtes pertinentes." })));
    const searchWeb = vi.fn().mockRejectedValue(new Error("Ne doit pas être appelé"));
    const loadAIHubServiceContext = vi.fn().mockRejectedValue(new Error("Ne doit pas être appelé"));
    const result = await executeMissionStepWithAI(mock.database, {
      ...input, searchWeb, loadAIHubServiceContext, verifyResult: true,
    }, provider);
    expect(result).toMatchObject({ status: "completed", result: { verification: { status: "passed" } } });
    expect(searchWeb).not.toHaveBeenCalled();
    expect(loadAIHubServiceContext).not.toHaveBeenCalled();
    expect(provider.generate).toHaveBeenCalledTimes(2);
    expect(provider.generate.mock.calls[0][0].message).toContain("PRÉPARATION DES REQUÊTES UNIQUEMENT");
    expect(provider.generate.mock.calls[1][0].message).toContain("N'exige aucune citation bibliographique");
  });

  it("maintient les citations obligatoires pour la recherche documentaire réelle", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.steps[0].title = "Effectuer la recherche documentaire";
    mission.steps[0].description = "Collecter deux sources scientifiques officielles sur les marées.";
    const mock = createDatabase(mission);
    const provider = createProvider("groq", "research-model", vi.fn().mockResolvedValue("Synthèse sans référence."));
    const searchWeb = vi.fn().mockResolvedValue([{
      title: "Documentation officielle", url: "https://example.com/tides", content: "Extrait scientifique", score: 0.95, publishedDate: null,
    }]);
    const result = await executeMissionStepWithAI(mock.database, { ...input, searchWeb, verifyResult: true }, provider);
    expect(searchWeb).toHaveBeenCalled();
    expect(result).toMatchObject({ status: "failed", error: expect.stringContaining("[Source N]") });
    expect(provider.generate).toHaveBeenCalledTimes(2);
  });

  it("corrige une recherche documentaire sans citations sans relancer Tavily", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.steps[0].title = "Recherche documentaire";
    mission.steps[0].description = "Collecter des sources scientifiques sur les volcans et distinguer faits et hypothèses.";
    const mock = createDatabase(mission);
    const provider = createProvider("groq", "research-model", vi.fn()
      .mockResolvedValueOnce("Les volcans émettent du CO₂, sans référence.")
      .mockResolvedValueOnce("Les volcans émettent du CO₂. [Source 1]\nHypothèse : ils parlent, par métaphore.")
      .mockResolvedValueOnce(JSON.stringify({verdict:"pass",feedback:"Référence contrôlée."})));
    const searchWeb = vi.fn().mockResolvedValue([{
      title:"Volcanic gases", url:"https://example.com/volcanic-gases", content:"Les volcans émettent du CO₂.", score:0.99, publishedDate:null,
    }]);
    const result = await executeMissionStepWithAI(mock.database, {...input,searchWeb,verifyResult:true}, provider);
    expect(provider.generate).toHaveBeenCalledTimes(3);
    expect(provider.generate.mock.calls[1][0].message).toContain("CORRECTION AUTOMATIQUE DES RÉFÉRENCES DOCUMENTAIRES");
    expect(provider.generate.mock.calls[1][0].message).toContain("[Source 1] Volcanic gases");
    expect(searchWeb).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({status:"completed",result:{content:expect.stringContaining("[Source 1] https://example.com/volcanic-gases"),verification:{status:"passed"}}});
  });

  it("conserve un marqueur de citation dans un lien Markdown et substitue l’URL exacte", async () => {
    const mission = createMission({toolIds:["web.search"]});
    mission.steps[0].title = "Recherche documentaire";
    const mock = createDatabase(mission);
    const provider = createProvider("groq","research-model",vi.fn().mockResolvedValue("Fait sourcé. [Source 1](https://example.com/source)"));
    const searchWeb = vi.fn().mockResolvedValue([{title:"Source",url:"https://example.com/source",content:"Fait sourcé.",score:0.9,publishedDate:null}]);
    const result = await executeMissionStepWithAI(mock.database,{...input,searchWeb},provider);
    expect(provider.generate).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({status:"completed",result:{content:expect.stringContaining("[Source 1] https://example.com/source")}});
  });

  it("valide le cadrage de recherche sans exiger de citations pour les questions et refuse les questions tronquées", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.steps[0].title = "Définir le périmètre de recherche";
    mission.steps[0].description =
      "Lister les thématiques à couvrir et formuler les questions précises auxquelles répondre.";
    const mock = createDatabase(mission);
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn()
        .mockResolvedValueOnce([
          "## Thématiques",
          "- Navigation magnétique",
          "- Repères visuels",
          "- Mémoire géographique",
          "",
          "## Critères de fiabilité des sources",
          "- Sources institutionnelles officielles : NASA, ESA et organismes publics compétents.",
          "- Articles de revues scientifiques à comité de lecture, avec auteurs, revue, date et DOI si disponible.",
          "- Rapports techniques et scientifiques d'organismes reconnus, avec émetteur, référence et date.",
          "- Évaluer l'autorité de l'émetteur, la méthode, les données, la traçabilité, l'actualité, la distinction faits/résultats expérimentaux/hypothèses et le recoupement indépendant.",
          "",
          "## Questions de recherche",
          "1. Comment les animaux détectent-ils le champ magnétique terrestre ?",
          "2. Quels repères visuels utilisent-ils pour s'orienter dans leur environnement ?",
          "3. Comment mémorisent-ils les itinéraires et les lieux importants ?",
          "4. Dans quelle mesure ces mécanismes varient-ils selon les espèces ?",
          "5. Comment les chercheurs distinguent-ils les mécanismes démontrés des hypothèses ?",
          "6. Quelles expériences permettent de tester ces capacités de navigation ?",
        ].join("\n"))
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "Le cadrage est structuré et les six questions sont complètes.",
        }))
    );
    const searchWeb = vi.fn().mockResolvedValue([
      {
        title: "Article de recherche",
        url: "https://example.com/research",
        content: "Extrait de recherche pour contextualiser le sujet.",
        score: 0.95,
        publishedDate: null,
      },
    ]);

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: { verification: { status: "passed", agentId: "verifier" } },
    });
    expect(provider.generate.mock.calls[0][0].message).toContain(
      "6 à 8 questions de recherche distinctes"
    );
    expect(provider.generate.mock.calls[0][0].message).toContain(
      "Critères de fiabilité des sources"
    );
    expect(provider.generate.mock.calls[1][0].message).toContain(
      "Critères de fiabilité des sources"
    );
    expect(provider.generate.mock.calls[1][0].message).toContain(
      "articles de revues scientifiques à comité de lecture"
    );
    expect(provider.generate.mock.calls[1][0].message).toContain(
      "N'exige aucune citation bibliographique"
    );
    expect(mock.getMission().steps[0].status).toBe("completed");
  });


  it("impose les six thématiques demandées et un message clé pour chacune", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.steps[0].title = "Définir le périmètre et les axes de traitement";
    mission.steps[0].description =
      "Lister les thématiques à aborder (marées, éclairage nocturne, effets biologiques, climat, navigation, mythes) et les messages clés.";
    const mock = createDatabase(mission);
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn()
        .mockResolvedValueOnce("## Thématiques et messages clés\\nMarées — Message clé : les marées seraient profondément modifiées.\\nÉclairage nocturne — Message clé : les nuits seraient plus sombres.\\nEffets biologiques — Message clé : les rythmes biologiques seraient perturbés.\\nClimat — Message clé : certains équilibres climatiques changeraient.\\nNavigation — Message clé : des repères nocturnes disparaîtraient.\\nMythes — Message clé : les récits culturels autour de la Lune évolueraient.\\n\\n## Critères de fiabilité des sources\\nSources institutionnelles, articles évalués par les pairs et rapports scientifiques reconnus.\\n\\n## Questions de recherche\\n1. Comment les marées seraient-elles modifiées ?\\n2. Comment l'éclairage nocturne évoluerait-il ?\\n3. Quels effets biologiques seraient observés ?\\n4. Quelles conséquences climatiques sont plausibles ?\\n5. Comment la navigation serait-elle affectée ?\\n6. Comment les mythes évolueraient-ils ?")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "Les six thèmes et leurs messages clés sont présents sans thème supplémentaire.",
        }))
    );
    const searchWeb = vi.fn().mockResolvedValue([
      {
        title: "Source scientifique",
        url: "https://example.com/lunar-research",
        content: "Extrait scientifique.",
        score: 0.95,
        publishedDate: null,
      },
    ]);

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: { verification: { status: "passed" } },
    });
    const executionPrompt = provider.generate.mock.calls[0][0].message;
    expect(executionPrompt).toContain("PÉRIMÈTRE FERMÉ ET OBLIGATOIRE");
    expect(executionPrompt).toContain("marées; éclairage nocturne; effets biologiques; climat; navigation; mythes");
    expect(executionPrompt).toContain("au moins un message clé explicite");
    const verificationPrompt = provider.generate.mock.calls[1][0].message;
    expect(verificationPrompt).toContain("Refuse tout thème supplémentaire");
    expect(mock.getMission().steps[0].status).toBe("completed");
  });

  it("refuse un cadrage dont une question est tronquée", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.steps[0].title = "Définir le périmètre de recherche";
    mission.steps[0].description =
      "Lister les thématiques à couvrir et formuler les questions précises auxquelles répondre.";
    const mock = createDatabase(mission);
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn()
        .mockResolvedValueOnce("## Questions de recherche\\n1. Comment les animaux détectent-ils le champ magnétique terrestre ?\\n2. Quels repères visuels utilisent-ils pour s'orienter et comment les chercheurs")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "fail",
          feedback: "La deuxième question est inachevée.",
        }))
    );
    const searchWeb = vi.fn().mockResolvedValue([
      {
        title: "Article de recherche",
        url: "https://example.com/research",
        content: "Extrait de recherche.",
        score: 0.95,
        publishedDate: null,
      },
    ]);

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(result).toMatchObject({
      status: "failed",      error: expect.stringContaining("La deuxième question est inachevée"),
    });
    expect(mock.getMission().steps[0].status).toBe("failed");
  });

  it("cible les domaines officiels et exige la page d'accueil exacte", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.steps[0].description =
      "Identifier l'URL du site officiel quimper.bzh.";
    const mock = createDatabase(mission);
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn()
        .mockResolvedValueOnce("Site officiel : [Source 1]")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "La page d'accueil officielle est directement sourcée.",
        }))
    );
    const searchWeb = vi.fn().mockResolvedValue([
      {
        title: "Accueil officiel",
        url: "https://www.quimper.bzh/",
        content: "Site officiel de la ville de Quimper.",
        score: 0.99,
        publishedDate: null,
      },
      {
        title: "Résultat tiers",
        url: "https://example.com/quimper",
        content: "Page non officielle.",
        score: 0.98,
        publishedDate: null,
      },
    ]);

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(searchWeb).toHaveBeenCalledWith(
      expect.stringContaining("URL exacte de la page d'accueil du site officiel"),
      { includeDomains: ["quimper.bzh"] }
    );
    expect(provider.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("https://www.quimper.bzh/"),
      })
    );
    expect(vi.mocked(provider.generate).mock.calls[0][0].message).not.toContain(
      "example.com/quimper"
    );
    expect(result).toMatchObject({
      status: "completed",
      result: { content: "Site officiel : [Source 1] https://www.quimper.bzh/" },
    });
  });

  it("refuse une recherche officielle sans URL de page d'accueil", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.steps[0].description =
      "Identifier l'URL du site officiel (*.quimper.bzh ou *.quimper.fr).";
    const mock = createDatabase(mission);
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn().mockResolvedValue("Page officielle : [Source 1]")
    );
    const searchWeb = vi.fn().mockResolvedValue([
      {
        title: "Contact mairie",
        url: "https://www.quimper.bzh/contact",
        content: "Coordonnées de la mairie.",
        score: 0.99,
        publishedDate: null,
      },
    ]);

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(result).toMatchObject({
      status: "failed",
      error: expect.stringContaining("aucune adresse principale ne sera déduite"),
    });
    expect(provider.generate).not.toHaveBeenCalled();
    expect(mock.getMission().steps[0].status).toBe("failed");
  });

  it("refuse une référence de source inconnue", async () => {
    const mock = createDatabase(
      createMission({ toolIds: ["web.search"] })
    );
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn().mockResolvedValue("Résultat non sourcé [Source 2].")
    );
    const searchWeb = vi.fn().mockResolvedValue([
      {
        title: "Documentation officielle",
        url: "https://example.com/docs",
        content: "Information vérifiée issue de la documentation.",
        score: 0.98,
        publishedDate: null,
      },
    ]);

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(result).toMatchObject({
      status: "failed",
      error: expect.stringContaining("référence de source inconnue"),
    });
    expect(mock.getMission().steps[0].status).toBe("failed");
  });

  it("remplace les URL inventées ou tronquées par les URL exactes des sources Tavily", async () => {
    const mock = createDatabase(
      createMission({ toolIds: ["web.search"] })
    );
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn()
        .mockResolvedValueOnce(
          "Horaires publiés par la mairie. [Source 1] Source : https://www.quimper.bzh/603-contact.htm"
        )
        .mockResolvedValueOnce(
          JSON.stringify({
            verdict: "pass",
            feedback: "La source Tavily exacte est conservée et l'URL inventée a été retirée.",
          })
        )
    );
    const searchWeb = vi.fn().mockResolvedValue([
      {
        title: "Contacter la mairie",
        url: "https://www.quimper.bzh/603-contact-coordonnees-ville-de-quimper.htm",
        content: "Horaires de l'hôtel de ville.",
        score: 0.99,
        publishedDate: null,
      },
    ]);

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: {
        content: "Horaires publiés par la mairie. [Source 1] https://www.quimper.bzh/603-contact-coordonnees-ville-de-quimper.htm Source : ",
      },
    });
    expect(result.status === "completed" ? result.result.content : "").not.toContain(
      "603-contact.htm"
    );
    expect(provider.generate).toHaveBeenCalledTimes(2);
    expect(mock.getMission().steps[0].status).toBe("completed");
  });

  it("préserve les URL source avec paramètres et ponctuation finale", async () => {
    const mock = createDatabase(
      createMission({ toolIds: ["web.search"] })
    );
    const sourceUrl = "https://example.org/paper_(2024)?version=1.2&ref=source!";
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn()
        .mockResolvedValueOnce("Étude scientifique consultée [Source 1].")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "L'URL exacte de la source est conservée.",
        }))
    );
    const searchWeb = vi.fn().mockResolvedValue([{
      title: "Étude scientifique (2024)",
      url: sourceUrl,
      content: "Résumé de l'étude.",
      score: 0.99,
      publishedDate: "2024-01-01",
    }]);

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: { content: expect.stringContaining(sourceUrl) },
    });
    expect(provider.generate).toHaveBeenCalledTimes(2);
    expect(mock.getMission().steps[0].status).toBe("completed");
  });

  it("valide une URL source contenant des parenthèses dans son chemin", async () => {
    const mock = createDatabase(
      createMission({ toolIds: ["web.search"] })
    );
    const sourceUrl = "https://example.org/paper_(2024)";
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn()
        .mockResolvedValueOnce("Étude scientifique consultée [Source 1].")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "La référence correspond exactement à la source Web récupérée.",
        }))
    );
    const searchWeb = vi.fn().mockResolvedValue([{
      title: "Étude scientifique (2024)",
      url: sourceUrl,
      content: "Résumé de l'étude.",
      score: 0.99,
      publishedDate: "2024-01-01",
    }]);

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: { content: expect.stringContaining(sourceUrl) },
    });
    expect(provider.generate).toHaveBeenCalledTimes(2);
    expect(mock.getMission().steps[0].status).toBe("completed");
  });

  it("bloque une étape nécessitant un outil externe non pris en charge", async () => {
    const mock = createDatabase(
      createMission({
        toolIds: ["external-tool"],
      })
    );

    const provider = createProvider(
      "groq",
      "test-model",
      vi.fn().mockResolvedValue("Résultat")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      input,
      provider
    );

    expect(result).toMatchObject({
      status: "not_ready",
    });

    expect(provider.generate).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
  });

  it("bloque une étape dont une dépendance n'est pas terminée", async () => {
    const mock = createDatabase(
      createMission({
        dependsOn: ["step-dependency"],
        dependencyStatus: "pending",
      })
    );

    const provider = createProvider(
      "groq",
      "test-model",
      vi.fn().mockResolvedValue("Résultat")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      input,
      provider
    );

    expect(result).toMatchObject({
      status: "not_ready",
      reason: "Une dépendance de cette étape n'est pas terminée.",
    });

    expect(provider.generate).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
  });

  it("refuse une mission inexistante", async () => {
    const mock = createDatabase();

    const provider = createProvider(
      "groq",
      "test-model",
      vi.fn().mockResolvedValue("Résultat")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      {
        ...input,
        missionId: "mission-inconnue",
      },
      provider
    );

    expect(result).toEqual({
      status: "not_found",    });

    expect(provider.generate).not.toHaveBeenCalled();
  });

  it("refuse une étape qui n'est pas prête", async () => {
    const mock = createDatabase(
      createMission({
        stepStatus: "pending",
      })
    );

    const provider = createProvider(
      "groq",
      "test-model",
      vi.fn().mockResolvedValue("Résultat")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      input,
      provider
    );

    expect(result.status).toBe("not_ready");

    expect(provider.generate).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
  });

  it("reprend une étape en échec et enregistre le nouvel essai", async () => {
    const mock = createDatabase(
      createMission({
        stepStatus: "failed",
      })
    );

    const provider = createProvider(
      "groq",
      "retry-model",
      vi.fn().mockResolvedValue(
        "Résultat obtenu après reprise."
      )
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      {
        ...input,
        retry: true,
      },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: {
        content: "Résultat obtenu après reprise.",
        provider: "groq",
        model: "retry-model",
      },
    });

    expect(provider.generate).toHaveBeenCalledTimes(1);
    expect(mock.getMission().steps[0].status).toBe("completed");

    expect(mock.events).toHaveLength(2);
    expect(mock.events[0].event_type).toBe("started");
    expect(mock.events[0].from_status).toBe("failed");
    expect(mock.events[1].event_type).toBe("completed");
  });

  it("relance une étape ready après consommation de l'approbation", async () => {
    const mock = createDatabase(
      createMission({
        stepStatus: "ready",
      })
    );

    const provider = createProvider(
      "groq",
      "retry-ready-model",
      vi.fn().mockResolvedValue(
        "Résultat obtenu après relance autorisée."
      )
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      {
        ...input,
        retry: true,
      },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: {
        content: "Résultat obtenu après relance autorisée.",
        provider: "groq",
        model: "retry-ready-model",
      },
    });

    expect(provider.generate).toHaveBeenCalledTimes(1);
    expect(mock.getMission().steps[0].status).toBe("completed");
    expect(mock.events).toHaveLength(2);
    expect(mock.events[0].from_status).toBe("ready");
    expect(mock.events[0].event_type).toBe("started");
  });

  it("refuse de reprendre une étape en échec sans autorisation de reprise", async () => {
    const mock = createDatabase(
      createMission({
        stepStatus: "failed",
      })
    );

    const provider = createProvider(
      "groq",
      "test-model",
      vi.fn().mockResolvedValue("Résultat")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      input,
      provider
    );

    expect(result).toMatchObject({
      status: "not_ready",
    });

    expect(provider.generate).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
    expect(mock.getMission().steps[0].status).toBe("failed");
  });

  it("autorise la préparation directe d'une étape read/prepare", async () => {
    const mock = createDatabase();

    const provider = createProvider(
      "groq",
      "preparation-model",
      vi.fn().mockResolvedValue("Analyse préparée.")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      {
        ...input,
        preparationOnly: true,
      },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: {
        content: "Analyse préparée.",
        provider: "groq",
      },
    });

    expect(provider.generate).toHaveBeenCalledTimes(1);
    expect(mock.getMission().steps[0].status).toBe("completed");
  });

  it.each(["modify", "sensitive"] as const)(
    "bloque la préparation directe d'une étape %s",
    async (permission) => {
      const mock = createDatabase(
        createMission({
          permissions: [permission],
        })
      );

      const provider = createProvider(
        "groq",
        "test-model",
        vi.fn().mockResolvedValue("Résultat")
      );

      const result = await executeMissionStepWithAI(
        mock.database,
        {
          ...input,
          permissions: [
            "read",
            "prepare",
            "modify",
            "sensitive",
          ],
          preparationOnly: true,
        },
        provider
      );

      expect(result.status).toBe("not_ready");
      expect(provider.generate).not.toHaveBeenCalled();
      expect(mock.events).toHaveLength(0);
    }
  );

  it("refuse la préparation directe sans permission prepare", async () => {
    const mock = createDatabase();

    const provider = createProvider(
      "groq",
      "test-model",
      vi.fn().mockResolvedValue("Résultat")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      {
        ...input,
        permissions: ["read"],
        preparationOnly: true,
      },
      provider
    );

    expect(result.status).toBe("not_ready");
    expect(provider.generate).not.toHaveBeenCalled();
    expect(mock.events).toHaveLength(0);
  });

  it("refuse la reprise directe en mode préparation", async () => {
    const mock = createDatabase();

    const provider = createProvider(
      "groq",
      "test-model",
      vi.fn().mockResolvedValue("Résultat")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      {
        ...input,
        preparationOnly: true,
        retry: true,
      },
      provider
    );

    expect(result.status).toBe("not_ready");    expect(provider.generate).not.toHaveBeenCalled();
  });

  it("transmet le résultat d'une dépendance à l'étape suivante", async () => {
    const mission = createMission({
      dependsOn: ["step-dependency"],
      dependencyStatus: "completed",
    });

    mission.steps[1].result = {
      content: "Résultat préalable vérifié.",
    };

    const mock = createDatabase(mission);

    const provider = createProvider(
      "groq",
      "context-model",
      vi.fn().mockResolvedValue(
        "Étape suivante terminée."
      )
    );

    await executeMissionStepWithAI(
      mock.database,
      input,
      provider
    );

    expect(provider.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining(
          "Résultat préalable vérifié."
        ),
      })
    );
  });

  it("transmet tous les résultats de ses dépendances sans inclure les autres étapes", async () => {
    const mission = createMission({
      dependsOn: ["step-dependency"],
      dependencyStatus: "completed",
    });

    mission.steps[0].dependsOn = [
      "step-dependency",
      "step-dependency-2",
    ];

    mission.steps[1].result = {
      content: "Premier résultat préalable.",
    };

    mission.steps.push({
      id: "step-dependency-2",
      missionId: mission.id,
      title: "Deuxième étape préalable",
      description: "Deuxième dépendance.",
      status: "completed",
      skillIds: [],
      toolIds: [],
      requiredPermissions: ["prepare"],
      dependsOn: [],
      result: {
        content: "Deuxième résultat préalable.",
      },
    });

    mission.steps.push({
      id: "step-unrelated",
      missionId: mission.id,
      title: "Étape indépendante",
      description: "Sans lien avec cette étape.",
      status: "completed",
      skillIds: [],
      toolIds: [],
      requiredPermissions: ["prepare"],
      dependsOn: [],
      result: {
        content: "Résultat qui ne doit pas être transmis.",
      },
    });

    const mock = createDatabase(mission);

    const provider = createProvider(
      "groq",
      "context-model",
      vi.fn().mockResolvedValue("Étape terminée.")
    );

    await executeMissionStepWithAI(
      mock.database,
      input,
      provider
    );

    const request = vi.mocked(provider.generate).mock.calls[0][0];

    expect(request.message).toContain(
      "Premier résultat préalable."
    );

    expect(request.message).toContain(
      "Deuxième résultat préalable."
    );

    expect(request.message).not.toContain(
      "Résultat qui ne doit pas être transmis."
    );
  });

  it("empêche deux exécutions simultanées de démarrer la même étape", async () => {
    const mock = createDatabase();

    const provider = createProvider(
      "groq",
      "concurrency-model",
      vi.fn().mockResolvedValue(
        "Résultat obtenu une seule fois."
      )
    );

    const results = await Promise.all([
      executeMissionStepWithAI(
        mock.database,
        input,
        provider
      ),
      executeMissionStepWithAI(
        mock.database,
        input,
        provider
      ),
    ]);

    expect(
      results.filter((result) => result.status === "completed")
    ).toHaveLength(1);

    expect(
      results.filter((result) => result.status === "not_ready")
    ).toHaveLength(1);

    expect(provider.generate).toHaveBeenCalledTimes(1);

    expect(mock.getMission().steps[0].status).toBe(
      "completed"
    );

    expect(mock.events).toHaveLength(2);
    expect(
      mock.events.filter((event) => event.event_type === "started")
    ).toHaveLength(1);

    expect(
      mock.events.filter((event) => event.event_type === "completed")
    ).toHaveLength(1);
  });

  it("valide un résultat uniquement après le verdict positif de Verifier", async () => {
    const mock = createDatabase();
    const provider = createProvider(
      "groq",
      "verification-model",
      vi.fn()
        .mockResolvedValueOnce("Analyse complète et structurée.")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "Le résultat répond à la consigne et ne présente pas d'omission détectée.",
        }))
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, verifyResult: true },
      provider
    );

    expect(result.status).toBe("completed");
    if (result.status !== "completed") return;
    expect(result.result.verification).toMatchObject({
      status: "passed",
      agentId: "verifier",
      feedback: "Le résultat répond à la consigne et ne présente pas d'omission détectée.",
      provider: "groq",
      model: "verification-model",
    });
    expect(provider.generate).toHaveBeenCalledTimes(2);
    expect(mock.getMission().steps[0].status).toBe("completed");
    expect(mock.events.at(-1)?.event_type).toBe("completed");
  });

  it("refuse un résultat lorsque Verifier détecte une insuffisance", async () => {
    const mock = createDatabase();
    const provider = createProvider(
      "groq",
      "verification-model",
      vi.fn()
        .mockResolvedValueOnce("Une réponse trop vague.")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "fail",
          feedback: "La réponse ne traite pas les points demandés.",
        }))
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, verifyResult: true },
      provider
    );

    expect(result).toMatchObject({
      status: "failed",
      error: "Vérification refusée : La réponse ne traite pas les points demandés.",
    });
    expect(provider.generate).toHaveBeenCalledTimes(2);
    expect(mock.getMission().steps[0].status).toBe("failed");
    expect(mock.getMission().steps[0].error).toContain("Vérification refusée");
    expect(mock.events.at(-1)?.event_type).toBe("failed");
  });

  it("récupère un verdict JSON mal formaté sans contourner la vérification", async () => {
    const mock = createDatabase();
    const provider = createProvider(
      "groq",
      "verification-model",
      vi.fn()
        .mockResolvedValueOnce("Résultat produit.")
        .mockResolvedValueOnce("Je pense que c'est bon.")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "Le résultat répond à la consigne après contrôle.",
        }))
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, verifyResult: true },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: { verification: { status: "passed", feedback: "Le résultat répond à la consigne après contrôle." } },
    });
    expect(provider.generate).toHaveBeenCalledTimes(3);
    expect(provider.generate.mock.calls[2][0].message).toContain("CORRECTION DE FORMAT");
    expect(mock.getMission().steps[0].status).toBe("completed");
  });
  it("échoue de manière fermée si le verdict reste illisible après une reprise", async () => {
    const mock = createDatabase();
    const provider = createProvider(
      "groq",
      "verification-model",
      vi.fn()
        .mockResolvedValueOnce("Résultat produit.")
        .mockResolvedValueOnce("Je pense que c'est bon.")
        .mockResolvedValueOnce("Toujours pas du JSON.")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, verifyResult: true },
      provider
    );

    expect(result).toMatchObject({
      status: "failed",
      error: "Le vérificateur a renvoyé un JSON invalide, y compris après une seconde demande au format strict.",
    });
    expect(provider.generate).toHaveBeenCalledTimes(3);
    expect(mock.getMission().steps[0].status).toBe("failed");
    expect(mock.events.at(-1)?.event_type).toBe("failed");
  });


  it("met une étape en attente lorsque des précisions utilisateur sont nécessaires", async () => {
    const mock = createDatabase();
    const provider = createProvider(
      "groq",
      "test-model",
      vi.fn().mockResolvedValue(JSON.stringify({
        angus_status: "needs_input",
        questions: ["Quelles sont les dates ?", "Quel budget prévoir ?"],
      }))
    );

    const result = await executeMissionStepWithAI(mock.database, input, provider);

    expect(result).toEqual({
      status: "needs_input",
      missionId: input.missionId,
      stepId: input.stepId,
      questions: ["Quelles sont les dates ?", "Quel budget prévoir ?"],
    });
    expect(mock.getMission().status).toBe("awaiting_input");
    expect(mock.getMission().steps[0].status).toBe("needs_input");
    expect(mock.getMission().steps[0].questions).toEqual([
      "Quelles sont les dates ?",
      "Quel budget prévoir ?",
    ]);
    expect(mock.events.at(-1)?.event_type).toBe("input_requested");
  });

  it("effectue plusieurs recherches documentaires ciblées sans demander les références à l'utilisateur", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.title = "Mission documentaire : Et si l'être humain devait vivre sur Mars ?";
    mission.objective = "Étudier les conditions physiques de Mars et les possibilités d'une présence humaine.";
    mission.steps[0].title = "Identifier et collecter les sources fiables";
    mission.steps[0].description = "Rechercher les données sur la gravité, la durée du jour, la température, l'atmosphère, les habitats, l'agriculture et les communications sur Mars.";
    mission.steps[0].skillIds = ["recherche"];
    const mock = createDatabase(mission);
    const searchWeb = vi.fn()
      .mockResolvedValueOnce([{
        title: "NASA Mars facts",
        url: "https://science.nasa.gov/mars/facts/",
        content: "Données physiques de Mars.",
        score: 0.99,
        publishedDate: null,
      }])
      .mockResolvedValueOnce([{
        title: "Étude scientifique sur Mars",
        url: "https://example.org/mars-study",
        content: "Publication scientifique évaluée par les pairs.",
        score: 0.95,
        publishedDate: "2025-01-01",
      }])
      .mockResolvedValueOnce([{
        title: "NASA technical report",
        url: "https://ntrs.nasa.gov/example",
        content: "Rapport technique sur les systèmes de support de vie.",
        score: 0.93,
        publishedDate: null,
      }]);
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn()
        .mockResolvedValueOnce("## Sources\n- NASA Mars facts [Source 1]\n- Étude scientifique [Source 2]\n- Rapport NASA [Source 3]")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "Les trois références correspondent aux sources fournies.",
        }))
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(result).toMatchObject({
      status: "completed",
      result: { verification: { status: "passed" } },
    });
    expect(searchWeb).toHaveBeenCalledTimes(3);
    expect(searchWeb.mock.calls.map((call) => call[0].toLowerCase()).join(" ")).toContain("nasa");
    expect(searchWeb.mock.calls.map((call) => call[0].toLowerCase()).join(" ")).toContain("publications scientifiques");
    expect(searchWeb.mock.calls.map((call) => call[0].toLowerCase()).join(" ")).toContain("rapports techniques");
    const prompt = provider.generate.mock.calls[0][0].message;
    expect(prompt).toContain("NASA Mars facts");
    expect(prompt).toContain("Étude scientifique sur Mars");
    expect(prompt).toContain("Ne demande jamais à l'utilisateur de fournir des sources");
    expect(result.status === "completed" && result.result.content).toContain("https://science.nasa.gov/mars/facts/");
  });

  it("choisit seul le format éditorial et recherche les références sans demander de précisions", async () => {
    const mission = createMission();
    mission.title = "Et si la Lune disparaissait demain ?";
    mission.objective = "Créer une vidéo documentaire de 60 secondes pour TikTok, Reels et Shorts.";
    mission.steps[0].title = "Définir le format et le style de la vidéo";
    mission.steps[0].description =
      "Choisir le type de réalisation (animation, live-action ou mix), la palette et le style visuel pour une vidéo de 60 secondes ; vérifier séparément les licences et droits d'utilisation des images NASA/ESA.";
    const mock = createDatabase(mission);
    const searchWeb = vi.fn().mockResolvedValue([{
      title: "NASA image and media usage guidance",
      url: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
      content: "Conditions officielles d'utilisation des images et médias NASA.",
      score: 0.96,
      publishedDate: null,
    }]);
    const provider = createProvider(
      "groq",
      "editorial-model",
      vi.fn()
        .mockResolvedValueOnce(JSON.stringify({
          angus_status: "needs_input",
          questions: ["Pouvez-vous choisir entre animation et images réelles et fournir des références ?"],
        }))
        .mockResolvedValueOnce("Format mixte : animation scientifique et images réalistes. Palette bleu nuit, blanc et ambre ; ton documentaire captivant. Ces choix visuels sont des décisions créatives. Les images NASA/ESA ne seront utilisées qu'après vérification de leurs conditions officielles de licence et de réutilisation [Source 1].")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "Les choix artistiques sont traités comme des décisions éditoriales et les conditions de licence sont sourcées.",
        }))
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(searchWeb).toHaveBeenCalledTimes(3);
    expect(provider.generate).toHaveBeenCalledTimes(3);
    expect(provider.generate.mock.calls[0][0].message).toContain("RÈGLE D'AUTONOMIE ÉDITORIALE");
    expect(provider.generate.mock.calls[1][0].message).toContain("CORRECTION OBLIGATOIRE — AUTONOMIE ANGUS");
    expect(provider.generate.mock.calls[2][0].message).toContain("N'exige aucune citation pour les décisions créatives");
    expect(provider.generate.mock.calls[2][0].message).toContain("licences, droits d'utilisation");
    expect(result).toMatchObject({
      status: "completed",
      result: { content: expect.stringContaining("Format mixte"), verification: { status: "passed" } },
    });
    expect(result.status === "completed" && result.result.content).toContain("https://www.nasa.gov/nasa-brand-center/images-and-media/");
    expect(mock.getMission().steps[0].status).toBe("completed");
  });

  it("ne demande pas à l'utilisateur les sources pendant le cadrage thématique", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.steps[0].title = "Définir le périmètre et les axes thématiques";
    mission.steps[0].description =
      "Lister les thèmes scientifiques afin de cadrer la recherche et le storytelling.";
    const mock = createDatabase(mission);
    const searchWeb = vi.fn().mockResolvedValue([{
      title: "Source scientifique pertinente",
      url: "https://example.org/science",
      content: "Résultat documentaire disponible pour le cadrage.",
      score: 0.95,
      publishedDate: null,
    }]);
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn()
        .mockResolvedValueOnce(JSON.stringify({
          angus_status: "needs_input",
          questions: ["Pouvez-vous fournir des articles scientifiques et des sources officielles ?"],
        }))
        .mockResolvedValueOnce("Axes scientifiques définis à partir du sujet et des résultats Web.")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb },
      provider
    );

    expect(searchWeb).toHaveBeenCalledTimes(1);
    expect(provider.generate).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      status: "completed",
      result: { content: expect.stringContaining("Axes scientifiques définis") },
    });
    expect(mock.getMission().steps[0].status).toBe("completed");
  });

  it("ne transforme pas une demande de références documentaires en question à l'utilisateur", async () => {
    const mission = createMission({ toolIds: ["web.search"] });
    mission.steps[0].title = "Identifier et collecter les sources fiables";
    mission.steps[0].description = "Rechercher les publications scientifiques et rapports officiels pertinents.";
    mission.steps[0].skillIds = ["recherche"];
    const mock = createDatabase(mission);
    const searchWeb = vi.fn().mockResolvedValue([{
      title: "Source scientifique",
      url: "https://example.org/research",
      content: "Extrait scientifique pertinent.",
      score: 0.9,
      publishedDate: null,
    }]);
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn().mockResolvedValue(JSON.stringify({
        angus_status: "needs_input",
        questions: ["Pouvez-vous fournir les références officielles et scientifiques ?"],
      }))
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb },
      provider
    );

    expect(result).toMatchObject({
      status: "failed",
      error: expect.stringContaining("ANGUS a encore demandé une intervention utilisateur"),
    });
    expect(mock.getMission().steps[0].status).toBe("failed");
    expect(mock.getMission().steps[0].status).not.toBe("needs_input");
  });

  it("recherche automatiquement les cinq axes du cadre narratif sur la disparition de la Lune", async () => {
    const mission = createMission();
    mission.title = "Et si la Lune disparaissait demain ?";
    mission.objective = "Créer une vidéo documentaire sur les conséquences de la disparition de la Lune.";
    mission.steps[0].title = "Définir les axes narratifs et les questions clés";
    mission.steps[0].description =
      "Identifier les grands thèmes à aborder (marées, rotation terrestre, éclairage nocturne, biodiversité, culture, etc.) et formuler les questions qui guideront la narration.";
    const mock = createDatabase(mission);
    const searchWeb = vi.fn().mockResolvedValue([{
      title: "Étude scientifique sur les effets lunaires",
      url: "https://example.org/lunar-effects",
      content: "Résultats scientifiques sur les effets de la Lune.",
      score: 0.95,
      publishedDate: null,
    }]);
    const provider = createProvider(
      "groq",
      "research-model",
      vi.fn()
        .mockResolvedValueOnce(JSON.stringify({
          angus_status: "needs_input",
          questions: ["Pouvez-vous fournir des sources scientifiques sur les marées et la biodiversité ?"],
        }))
        .mockResolvedValueOnce("Fil conducteur : montrer comment la disparition de la Lune transformerait progressivement les océans, les rythmes naturels et les repères humains.")
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb },
      provider
    );

    expect(searchWeb).toHaveBeenCalledTimes(3);
    expect(provider.generate).toHaveBeenCalledTimes(2);
    expect(provider.generate.mock.calls[0][0].message).toContain("cadrage");
    expect(provider.generate.mock.calls[1][0].message).toContain("CORRECTION OBLIGATOIRE — AUTONOMIE ANGUS");
    expect(result).toMatchObject({
      status: "completed",
      result: { content: expect.stringContaining("Fil conducteur") },
    });
  });


  it("recherche les faits scientifiques et contrôle les citations et la cohérence de la structure narrative", async () => {
    const mission = createMission();
    mission.title = "Et si la Lune disparaissait demain ?";
    mission.objective = "Créer une vidéo documentaire de 60 secondes pour TikTok, Reels et Shorts.";
    mission.steps[0].title = "Définir le format vidéo et la structure narrative";
    mission.steps[0].description = "Choisir le découpage temporel en 3 segments d'environ 20 secondes et un style mixte animation et images réelles.";
    const mock = createDatabase(mission);
    const searchWeb = vi.fn()
      .mockResolvedValueOnce([{
        title: "NASA — Moon facts",
        url: "https://science.nasa.gov/moon/facts/",
        content: "Informations scientifiques sur la Lune et ses effets.",
        score: 0.98,
        publishedDate: "2025-01-10",
      }])
      .mockResolvedValueOnce([{
        title: "Étude sur les marées terrestres",
        url: "https://example.org/tides-study",
        content: "Étude sur les interactions gravitationnelles et les marées.",
        score: 0.96,
        publishedDate: "2024-06-01",
      }])
      .mockResolvedValueOnce([{
        title: "YouTube Shorts guidance",
        url: "https://support.google.com/youtube/answer/10059070",
        content: "Conseils officiels pour les vidéos Shorts.",
        score: 0.94,
        publishedDate: null,
      }]);
    const provider = createProvider(
      "groq",
      "narrative-model",
      vi.fn()
        .mockResolvedValueOnce([
          "## Structure en trois segments",
          "### Segment 1 — La disparition",
          "Fait établi : la Lune contribue aux marées terrestres [Source 1].",
          "Hypothèse : les nuits seraient plus sombres, sans quantifier cet effet faute de mesure sourcée.",
          "### Segment 2 — Les océans",
          "Fait établi : les interactions gravitationnelles Terre-Lune participent aux marées [Source 2].",
          "### Segment 3 — Le temps long",
          "Hypothèse : sans le freinage de marée lunaire, l'évolution future de la rotation terrestre serait différente ; aucun changement brutal immédiat n'est affirmé.",
          "Choix narratif : conclure sur les conséquences possibles à long terme.",
        ].join("\\n"))
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "Les faits sont sourcés, les hypothèses séparées et les segments cohérents.",
        }))
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(searchWeb).toHaveBeenCalledTimes(3);
    const queries = searchWeb.mock.calls.map((call) => call[0].toLowerCase()).join(" ");
    expect(queries).toContain("disparition de la lune");
    expect(queries).toContain("rotation terrestre");
    expect(queries).toContain("youtube shorts");
    const authorPrompt = provider.generate.mock.calls[0][0].message;
    expect(authorPrompt).toContain("RÈGLE DE STRUCTURE NARRATIVE DOCUMENTAIRE");
    expect(authorPrompt).toContain("2 ou 3 idées scientifiques utiles à l'histoire");
    expect(authorPrompt).toContain("Respecte exactement la durée totale");
    const verifierPrompt = provider.generate.mock.calls[1][0].message;
    expect(verifierPrompt).toContain("https://science.nasa.gov/moon/facts/");
    expect(verifierPrompt).toContain("https://example.org/tides-study");
    expect(verifierPrompt).not.toContain("https://support.google.com/youtube/answer/10059070");
    expect(verifierPrompt).toContain("reste simple et grand public");
    expect(verifierPrompt).toContain("durée totale et la répartition des segments");
    expect(result).toMatchObject({
      status: "completed",
      result: { verification: { status: "passed" } },
    });
    if (result.status === "completed") {
      expect(result.result.content).toContain("https://science.nasa.gov/moon/facts/");
      expect(result.result.content).toContain("https://example.org/tides-study");
    }
  });

  it("recherche les preuves, dates et licences pendant l'analyse du projet et contrôle les quatre livrables", async () => {
    const mission = createMission();
    mission.title = "Et si la Lune disparaissait demain ?";
    mission.objective = "Créer une vidéo documentaire de 60 secondes en 9:16 pour TikTok, destinée au public 18-35 ans.";
    mission.steps[0].title = "Analyse du projet et définition des livrables";
    mission.steps[0].description = "Passer en revue les exigences, formaliser le script, le storyboard, la liste de sources et le plan de production.";
    const mock = createDatabase(mission);
    const searchWeb = vi.fn().mockResolvedValue([
      {
        title: "Données scientifiques officielles",
        url: "https://example.org/science",
        content: "Données et observations scientifiques pertinentes.",
        score: 0.96,
        publishedDate: null,
      },
    ]);
    const provider = createProvider(
      "groq",
      "project-analysis-model",
      vi.fn()
        .mockResolvedValueOnce([
          "Public cible : 18–35 ans.",
          "Livrables : script, storyboard, liste de sources et plan de production.",
          "Les affirmations scientifiques non étayées sont exclues.",
          "Date de publication : date non précisée.",
          "Registre des licences : les contenus non vérifiés sont exclus.",
          "Source : [Source 1]",
        ].join("\\n"))
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "Les livrables, dates et limites de licence sont explicités.",
        }))
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(searchWeb).toHaveBeenCalledTimes(3);
    expect(searchWeb.mock.calls[0][0]).toContain("vérifier les affirmations factuelles");
    expect(searchWeb.mock.calls[1][0]).toContain("durées chronologie");
    expect(searchWeb.mock.calls[2][0]).toContain("licences médias");
    const authorPrompt = provider.generate.mock.calls[0][0].message;
    expect(authorPrompt).toContain("18–35 ans");
    expect(authorPrompt).toContain("script, storyboard, liste de sources et plan de production");
    expect(authorPrompt).toContain("date non précisée");
    expect(authorPrompt).toContain("registre des droits et licences");
    expect(authorPrompt).toContain("Date de publication : date non précisée");
    const verifierPrompt = provider.generate.mock.calls[1][0].message;
    expect(verifierPrompt).toContain("Contrôle spécifique de l'analyse du projet");
    expect(verifierPrompt).toContain("des quatre livrables distincts");
    expect(verifierPrompt).toContain("registre des licences");
    expect(result).toMatchObject({
      status: "completed",
      result: { verification: { status: "passed" } },
    });
  });


  it("réduit le contexte des étapes d'identification des thématiques", async () => {
    const mission = createMission({ toolIds: ["web.search"], dependsOn: ["step-dependency"], dependencyStatus: "completed" });
    mission.title = "Et si la Lune disparaissait demain ?";
    mission.objective = "Identifier les conséquences possibles pour la Terre.";
    mission.steps[0].title = "Identification des thématiques scientifiques clés";
    mission.steps[0].description = "Lister les domaines impactés par la disparition de la Lune.";
    mission.steps[1].result = { content: "D".repeat(5000) };
    const mock = createDatabase(mission);
    const searchWeb = vi.fn().mockResolvedValue(
      Array.from({ length: 10 }, (_, index) => ({
        title: `Source scientifique ${index + 1}`,
        url: `https://example.org/source-${index + 1}`,
        content: "F".repeat(1000),
        score: 0.9,
        publishedDate: null,
      }))
    );
    const provider = createProvider("groq", "theme-model", vi.fn().mockResolvedValue("Les principaux thèmes sont les marées, les nuits et la stabilité de l'axe terrestre. [Source 1]"));

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb },
      provider
    );

    expect(result.status).toBe("completed");
    const prompt = provider.generate.mock.calls[0][0].message;
    expect(prompt.match(/Référence de citation : \[Source/g)).toHaveLength(6);
    expect(prompt).toContain("Titre : Source scientifique 6");
    expect(prompt).not.toContain("https://example.org/source-7");
    expect(prompt).not.toContain("D".repeat(1300));
    expect(prompt).not.toContain("F".repeat(400));
  });

  it("prépare un script/storyboard court avec une recherche scientifique ciblée et un contexte borné", async () => {
    const mission = createMission({ toolIds: ["web.search"], dependsOn: ["step-dependency"], dependencyStatus: "completed" });
    mission.title = "Et si la Lune disparaissait demain ?";
    mission.objective = "Créer une vidéo de 60 secondes pour TikTok/Reels/Shorts.";
    mission.steps[0].title = "Création du contenu";
    mission.steps[0].description = "Rédiger un script fluide de 60 s avec les faits vérifiés et les hypothèses, élaborer un storyboard et une liste de références.";
    mission.steps[1].title = "Recherche documentaire";
    mission.steps[1].result = { content: "Faits vérifiés. " + "D".repeat(14000), provider: "groq", model: "test" };
    const mock = createDatabase(mission);
    const searchWeb = vi.fn().mockResolvedValue(Array.from({ length: 15 }, (_, index) => ({
      title: `Source scientifique ${index + 1}`,
      url: `https://example.org/source-${index + 1}`,
      content: "F".repeat(1500),
      score: 0.9,
      publishedDate: null,
    })));
    const generate = vi.fn().mockResolvedValueOnce("Script et storyboard : fait sourcé [Source 1].").mockResolvedValueOnce(JSON.stringify({verdict:"pass",feedback:"Sources et durée contrôlées."}));
    const result = await executeMissionStepWithAI(mock.database, { ...input, searchWeb, verifyResult:true }, createProvider("groq", "test-model", generate));
    expect(result.status).toBe("completed");
    expect(searchWeb).toHaveBeenCalledTimes(2);
    expect(searchWeb.mock.calls[0][0]).toContain("sources institutionnelles officielles");
    expect(searchWeb.mock.calls[1][0]).toContain("publications scientifiques");
    expect(searchWeb.mock.calls[0][0]).not.toContain("Creative Codes");
    const prompt = generate.mock.calls[0][0].message;
    expect(prompt).toContain("PRODUCTION VIDÉO COURTE — LIVRABLE COMPACT");
    expect(prompt).toContain("un seul tableau script + storyboard");
    expect(prompt).toContain("Faits vérifiés.");
    expect(prompt).toContain("original conservé");
    expect(prompt.match(/Référence de citation : \[Source/g)).toHaveLength(8);
    expect(prompt).not.toContain("D".repeat(5501));
    expect(prompt).not.toContain("F".repeat(951));
    expect(prompt).not.toContain("Source scientifique 9");
    expect(generate).toHaveBeenCalledTimes(2);
    const verifierPrompt = generate.mock.calls[1][0].message;
    expect(verifierPrompt).toContain("Contrôle le livrable compact");
    expect(verifierPrompt).toContain("Refuse les preuves manquantes");
    expect(verifierPrompt).toContain("https://example.org/source-1");
    expect(verifierPrompt).toContain("F".repeat(950));
    expect(verifierPrompt).not.toContain("https://example.org/source-2");
  });


  it.each([true, false])("corrige les citations du script 30 s sans nouvelle recherche (correction valide : %s)", async (valid) => {
    const mission = createMission({ toolIds: ["web.search"], dependsOn: ["step-dependency"], dependencyStatus: "completed" });
    mission.title = "Et si Louis XIV n'avait pas existé ?";
    mission.objective = "Réaliser une vidéo de 30 secondes.";
    mission.steps[0].title = "Création du contenu";
    mission.steps[0].description = "Rédiger un script de 30 s avec les faits validés et produire un storyboard de 4 séquences.";
    mission.steps[1].title = "Recherche documentaire";
    mission.steps[1].result = { content: "Fait historique [Source 12].", provider: "groq", model: "test" };
    const mock = createDatabase(mission);
    const searchWeb = vi.fn().mockResolvedValue([{ title: "Archives historiques", url: "https://example.org/archives", content: "Louis XIV a régné sur la France.", score: 0.99, publishedDate: null }]);
    const generate = vi.fn()
      .mockResolvedValueOnce("Script et storyboard : Louis XIV a régné [Source 12].")
      .mockResolvedValueOnce(valid ? "Script et storyboard : Louis XIV a régné [Source 1]." : "Script : Louis XIV a régné [Source 12].");
    const result = await executeMissionStepWithAI(mock.database, { ...input, searchWeb, verifyResult:false }, createProvider("groq", "test-model", generate));
    expect(searchWeb).toHaveBeenCalledTimes(2);
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[0][0].message).toContain("PRODUCTION VIDÉO COURTE — LIVRABLE COMPACT");
    expect(generate.mock.calls[0][0].message).not.toContain("[Source 12]");
    const correction = generate.mock.calls[1][0].message;
    expect(correction).toContain("CORRECTION AUTOMATIQUE DES RÉFÉRENCES DU SCRIPT");
    expect(correction).toContain("30 s");
    expect(correction).toContain("4 séquences");
    expect(correction).toContain("[Source 1] Archives historiques");
    if (valid) expect(result).toMatchObject({status:"completed",result:{content:expect.stringContaining("[Source 1] https://example.org/archives")}});
    else expect(result).toMatchObject({status:"failed",error:expect.stringContaining("référence de source inconnue")});
  });

  it("corrige automatiquement les références inconnues avant la vérification finale", async () => {
    const mission = createMission({
      toolIds: ["web.search"],
      dependsOn: ["step-dependency"],
      dependencyStatus: "completed",
    });
    mission.title = "Et si la Lune disparaissait demain ?";
    mission.objective = "Compiler un dossier final de vidéo de 60 secondes.";
    mission.steps[0].title = "Vérification finale et livraison";
    mission.steps[0].description =
      "Contrôler le script et le storyboard, corriger les références et compiler le dossier final.";
    mission.steps[1].result = {
      content: "Recherche documentaire antérieure : marées lunaires et solaires. [Source 1]",
    };
    const mock = createDatabase(mission);
    const searchWeb = vi.fn().mockResolvedValue([
      { title: "Vidéo non scientifique", url: "https://www.youtube.com/watch?v=test", content: "Opinion non vérifiée", score: 1, publishedDate: null },
      {
        title: "NASA — Tides",
        url: "https://science.nasa.gov/moon/tides/",
        content: "La Lune et le Soleil contribuent aux marées.",
        score: 0.99,
        publishedDate: null,
      },
      {
        title: "NOAA — Tides",
        url: "https://www.noaa.gov/education/resource-collections/ocean-coasts/tides",
        content: "Les marées sont dues à la Lune et au Soleil.",
        score: 0.98,
        publishedDate: null,
      },
    ]);
    const provider = createProvider(
      "groq",
      "final-model",
      vi.fn()
        .mockResolvedValueOnce("Script final : les marées s'arrêtent. [Source 7]")
        .mockResolvedValueOnce("Script corrigé : les marées solaires subsistent, mais elles sont plus faibles. [Source 1]\nSources : NASA — Tides.")
        .mockResolvedValueOnce(JSON.stringify({
          verdict: "pass",
          feedback: "Les références correspondent aux sources autorisées et le fait scientifique est corrigé.",
        }))
    );

    const result = await executeMissionStepWithAI(
      mock.database,
      { ...input, searchWeb, verifyResult: true },
      provider
    );

    expect(provider.generate).toHaveBeenCalledTimes(3);
    const finalPrompt = provider.generate.mock.calls[0][0].message;
    expect(finalPrompt).toContain("RÉVISION FINALE AUTONOME");
    expect(finalPrompt).not.toContain("Vidéo non scientifique");
    expect(searchWeb.mock.calls[0][0]).toContain("sources institutionnelles officielles");
    expect(searchWeb.mock.calls[0][1].includeDomains).toContain("nasa.gov");
    expect(searchWeb.mock.calls[1][0]).toContain("publications scientifiques évaluées par les pairs");
    expect(finalPrompt.length).toBeLessThan(18000);
    expect(provider.generate.mock.calls[1][0].message).toContain("CORRECTION AUTOMATIQUE DES RÉFÉRENCES");
    expect(provider.generate.mock.calls[1][0].message).toContain("[Source 1] NASA — Tides — https://science.nasa.gov/moon/tides/");
    expect(result).toMatchObject({
      status: "completed",
      result: { content: expect.stringContaining("les marées solaires subsistent"), verification: { status: "passed" } },
    });
    expect(mock.getMission().steps[0].status).toBe("completed");
  });


  it("reconstruit les URL, titres et dates du tableau final avant chaque verdict sans inventer de métadonnées", async () => {
    const mission = createMission({ toolIds:["web.search"], dependsOn:["step-dependency"], dependencyStatus:"completed" });
    mission.title = "Vidéo sur la migration des oiseaux";
    mission.objective = "Compiler un dossier final de 30 secondes.";
    mission.steps[0].title = "Vérification finale et livraison";
    mission.steps[0].description = "Contrôler le script et le storyboard, les sources et la durée totale de 30 s.";
    const mock = createDatabase(mission);
    const url = "https://example.org/study";
    const source = {title:"Migration study | Journal",url,content:"A single study reported partial compensation. Author: Example Author.",score:0.99,publishedDate:null};
    const draft = [
      "Des études montrent une compensation. [Source 1]",
      "| Source | Titre | Organisme/auteur | Date de publication | URL exacte |",
      "| --- | --- | --- | --- | --- |",
      "| [Source 1] | Migration study | Example Author | 2024 | https://invented.example/path |",
    ].join("\n");
    const corrected = draft.replace("Des études montrent une compensation.", "Une étude rapporte une compensation partielle.");
    const generate = vi.fn().mockResolvedValueOnce(draft)
      .mockResolvedValueOnce(JSON.stringify({verdict:"fail",feedback:"Une seule étude et compensation partielle."}))
      .mockResolvedValueOnce(corrected)
      .mockResolvedValueOnce(JSON.stringify({verdict:"pass",feedback:"Faits et références conformes."}));
    const searchWeb = vi.fn().mockResolvedValue([source]);
    const result = await executeMissionStepWithAI(mock.database,{...input, searchWeb, verifyResult:true}, createProvider("groq","final-model",generate));
    const expectedRow = "| [Source 1] " + url + " | Migration study \\| Journal | Example Author | non précisée | [Source 1] " + url + " |";
    for (const index of [1,3]) {
      const prompt = generate.mock.calls[index][0].message;
      expect(prompt).toContain(expectedRow);
      expect(prompt).not.toContain("https://invented.example");
      expect(prompt).not.toContain("| 2024 |");
    }
    expect(generate.mock.calls[2][0].message).toContain('"publishedDate":null');
    expect(generate.mock.calls[2][0].message).toContain("30 s");
    expect(generate.mock.calls[2][0].message).toContain("Une seule étude et compensation partielle.");
    expect(generate).toHaveBeenCalledTimes(4);
    expect(result).toMatchObject({status:"completed",result:{content:expect.stringContaining(expectedRow),verification:{status:"passed"}}});
  });

  it("réutilise les sources conservées sans relancer Tavily lors de la livraison finale", async () => {
    const mission = createMission({ toolIds: ["web.search"], dependsOn: ["step-dependency"], dependencyStatus: "completed" });
    mission.title = "Dossier documentaire sur les océans";
    mission.objective = "Compiler un dossier documentaire sur les océans.";
    mission.steps[0].title = "Vérification finale et livraison";
    mission.steps[0].description = "Compiler le dossier et vérifier les sources.";
    const sources = [
      { title: "NOAA", url: "https://www.noaa.gov/ocean", content: "Les océans couvrent la majorité de la surface terrestre.", score: 0.99, publishedDate: null },
      { title: "NASA", url: "https://science.nasa.gov/earth/", content: "Les océans jouent un rôle dans le climat.", score: 0.98, publishedDate: null },
    ];
    mission.steps[1].result = { content: "Recherche documentaire terminée.", sources };
    const mock = createDatabase(mission);
    const searchWeb = vi.fn().mockResolvedValue([]);
    const provider = createProvider("groq", "final-model", vi.fn()
      .mockResolvedValueOnce("Les océans couvrent la majorité de la surface terrestre. [Source 1]")
      .mockResolvedValueOnce(JSON.stringify({ verdict: "pass", feedback: "Source pertinente." })));
    const result = await executeMissionStepWithAI(mock.database, { ...input, searchWeb, verifyResult: true }, provider);
    expect(searchWeb).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: "completed", result: { sources, verification: { status: "passed" } } });
  });

  it("répare un refus de vérification finale avec les preuves officielles puis exige un nouveau verdict", async () => {
    const mission = createMission({ toolIds: ["web.search"], dependsOn: ["step-dependency"], dependencyStatus: "completed" });
    mission.title = "Et si la Lune disparaissait demain ?";
    mission.objective = "Dossier final de vidéo de 60 secondes";
    mission.steps[0].title = "Vérification finale et livraison";
    mission.steps[0].description = "Vérifier le script et les sources scientifiques.";
    const mock = createDatabase(mission);
    const searchWeb = vi.fn().mockResolvedValue([
      { title: "Futura", url: "https://www.futura-sciences.com/article", content: "Vulgarisation", score: 1, publishedDate: null },
      { title: "NASA — Tides", url: "https://science.nasa.gov/moon/tides/", content: "La Lune et le Soleil contribuent aux marées.", score: 0.9, publishedDate: null },
    ]);
    const provider = createProvider("groq", "final-model", vi.fn()
      .mockResolvedValueOnce("Les marées sont causées par la Lune et le Soleil. [Source 1] La Lune disparaîtra bientôt.")
      .mockResolvedValueOnce(JSON.stringify({ verdict: "fail", feedback: "La dernière phrase est sans source." }))
      .mockResolvedValueOnce("Les marées sont dues à la Lune et au Soleil. [Source 1]")
      .mockResolvedValueOnce(JSON.stringify({ verdict: "pass", feedback: "Les faits sont sourcés." })));
    const result = await executeMissionStepWithAI(mock.database, { ...input, searchWeb, verifyResult: true }, provider);
    expect(provider.generate).toHaveBeenCalledTimes(4);
    expect(provider.generate.mock.calls[0][0].message).not.toContain("Vulgarisation");
    expect(provider.generate.mock.calls[2][0].message).toContain("La dernière phrase est sans source");
    expect(result).toMatchObject({status: "completed", result: {verification: {status: "passed"}, content: expect.not.stringContaining("disparaîtra bientôt")}});
  });

  it("attend le délai indiqué par Groq avant une nouvelle tentative après un 429", async () => {
    vi.useFakeTimers();
    try {
      const mock = createDatabase();
      const generate = vi.fn()
        .mockRejectedValueOnce(new ProviderError("groq", 429, "Rate limit reached. Please try again in 0s."))
        .mockResolvedValueOnce("Résultat obtenu après la pause.");
      const provider = createProvider("groq", "retry-model", generate);

      const pending = executeMissionStepWithAI(mock.database, input, provider);
      await vi.runAllTimersAsync();
      const result = await pending;

      expect(result).toMatchObject({ status: "completed" });
      expect(generate).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("applique un délai de secours si OpenRouter répond 429 sans indiquer de délai", async () => {
    vi.useFakeTimers();
    try {
      const mock = createDatabase();
      const primary = createProvider(
        "groq",
        "primary-model",
        vi.fn().mockRejectedValue(new ProviderError("groq", 500))
      );
      const fallbackGenerate = vi.fn()
        .mockRejectedValueOnce(new ProviderError("openrouter", 429, "Provider returned error"))
        .mockResolvedValueOnce("Résultat obtenu après attente du secours.");
      const fallback = createProvider("openrouter", "fallback-model", fallbackGenerate);

      const pending = executeMissionStepWithAI(mock.database, input, primary, fallback);
      await vi.runAllTimersAsync();
      const result = await pending;

      expect(result).toMatchObject({
        status: "completed",
        result: { provider: "openrouter", content: "Résultat obtenu après attente du secours." },
      });
      expect(fallbackGenerate).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("réessaie deux fois si Groq prolonge sa fenêtre de limitation", async () => {
    vi.useFakeTimers();
    try {
      const mock = createDatabase();
      const generate = vi.fn()
        .mockRejectedValueOnce(new ProviderError("groq", 429, "Please try again in 0s."))
        .mockRejectedValueOnce(new ProviderError("groq", 429, "Please try again in 0s."))
        .mockResolvedValueOnce("Résultat obtenu après deux attentes.");
      const provider = createProvider("groq", "retry-model", generate);

      const pending = executeMissionStepWithAI(mock.database, input, provider);
      await vi.runAllTimersAsync();
      const result = await pending;

      expect(result).toMatchObject({ status: "completed" });
      expect(generate).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("conserve un dossier non validé, attend la fin de la pause et reprend uniquement le vérificateur", async () => {
    vi.useFakeTimers({toFake:["Date"]});
    try {
      const mission = createMission({ toolIds: ["web.search"], dependsOn: ["step-dependency"], dependencyStatus: "completed" });
      mission.title = "Et si la Lune disparaissait demain ?";
      mission.objective = "Dossier final de vidéo de 60 secondes";
      mission.steps[0].title = "Vérification finale et livraison";
      mission.steps[0].description = "Contrôler la conformité du script et du storyboard aux sources recueillies, vérifier la distinction faits/hypothèses, s’assurer du respect de la durée et du ton. Assembler le dossier final (script, storyboard, liste de sources).";
      const mock = createDatabase(mission);
      const searchWeb = vi.fn().mockResolvedValue([{title:"NASA — Tides",url:"https://science.nasa.gov/moon/tides/",content:"La Lune et le Soleil contribuent aux marées.",score:0.9,publishedDate:null}]);
      const generate = vi.fn()
        .mockResolvedValueOnce("Les marées sont causées par la Lune et le Soleil. [Source 1]")
        .mockRejectedValueOnce(new ProviderError("ai-hub", 502, "HTTP 429 — COOLDOWN", 1000))
        .mockResolvedValueOnce(JSON.stringify({verdict:"pass",feedback:"Les faits sont sourcés."}));
      const provider = createProvider("groq","final-model",generate);
      const params = {...input, searchWeb, verifyResult:true};
      const first = await executeMissionStepWithAI(mock.database,params,provider);
      expect(first).toMatchObject({status:"failed", error:expect.stringContaining("Brouillon conservé")});
      const saved = mock.getMission().steps[0];
      expect(saved.result).toBeUndefined();
      expect(saved.verificationCheckpoint?.content).toContain("Les marées");
      expect(saved.verificationCheckpoint?.sources).toHaveLength(1);
      expect(saved.retryNotBeforeMs).toBeGreaterThan(Date.now());
      const searchCount = searchWeb.mock.calls.length;
      const early = await executeMissionStepWithAI(mock.database,{...params,retry:true},provider);
      expect(early.status).toBe("failed");
      expect(generate).toHaveBeenCalledTimes(2);
      expect(searchWeb).toHaveBeenCalledTimes(searchCount);
      vi.setSystemTime(Date.now()+1500);
      const resumed = await executeMissionStepWithAI(mock.database,{...params,retry:true},provider);
      expect(resumed).toMatchObject({status:"completed",result:{provider:"groq",model:"final-model",verification:{status:"passed"}}});
      expect(generate).toHaveBeenCalledTimes(3);
      const prompt = generate.mock.calls[2][0].message;
      expect(prompt).toContain("RÔLE : VÉRIFICATEUR INDÉPENDANT ANGUS");
      expect(prompt).toContain("Contrôle le dossier complet, sans le réécrire");
      expect(prompt).toContain(saved.verificationCheckpoint!.content);
      expect(prompt).toContain("https://science.nasa.gov/moon/tides/");
      expect(prompt).toContain("La Lune et le Soleil contribuent aux marées.");
      expect(prompt).toContain("Distingue faits établis et hypothèses");
      expect(prompt).toContain("durées des segments et leur somme");
      expect(prompt).toContain("aucun droit ou licence non démontré");
      expect(searchWeb).toHaveBeenCalledTimes(searchCount);
      expect(mock.getMission().steps[0].verificationCheckpoint).toBeUndefined();
      expect(mock.getMission().steps[0].retryNotBeforeMs).toBeUndefined();
    } finally { vi.useRealTimers(); }
  });

  it("ne réessaie pas trois fois une cascade AI HUB déjà saturée", async () => {
    const mock = createDatabase();
    const generate = vi.fn().mockRejectedValue(new ProviderError("ai-hub",429,"Limite atteinte",120000));
    const provider = createProvider("ai-hub","managed",generate);
    const result = await executeMissionStepWithAI(mock.database,input,provider);
    expect(result.status).toBe("failed");
    expect(generate).toHaveBeenCalledTimes(1);
    expect(mock.getMission().steps[0].retryNotBeforeMs).toBeGreaterThan(Date.now());
    await executeMissionStepWithAI(mock.database,{...input,retry:true},provider);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("refait le dossier si son objectif a changé depuis le point de reprise", async () => {
    const mission = createMission({ toolIds:["web.search"], dependsOn:["step-dependency"], dependencyStatus:"completed" });
    mission.title = "Et si la Lune disparaissait demain ?";
    mission.objective = "Dossier final de vidéo de 60 secondes";
    mission.steps[0].title = "Vérification finale et livraison";
    mission.steps[0].description = "Vérifier le script et les sources scientifiques.";
    const mock = createDatabase(mission);
    const searchWeb = vi.fn().mockResolvedValue([{title:"NASA — Tides",url:"https://science.nasa.gov/moon/tides/",content:"La Lune et le Soleil contribuent aux marées.",score:0.9,publishedDate:null}]);
    const generate = vi.fn().mockResolvedValueOnce("Premier dossier. [Source 1]")
      .mockRejectedValueOnce(new ProviderError("groq",503))
      .mockResolvedValueOnce("Nouveau dossier. [Source 1]")
      .mockResolvedValueOnce(JSON.stringify({verdict:"pass",feedback:"Conforme."}));
    const provider = createProvider("groq","final-model",generate);
    const params = {...input,searchWeb,verifyResult:true};
    expect((await executeMissionStepWithAI(mock.database,params,provider)).status).toBe("failed");
    const updated = mock.getMission();
    expect(updated.steps[0].verificationCheckpoint).toBeDefined();
    updated.objective = "Nouveau dossier final de vidéo de 90 secondes";
    const updatedMock = createDatabase(updated);
    const searchCount = searchWeb.mock.calls.length;
    expect((await executeMissionStepWithAI(updatedMock.database,{...params,retry:true},provider)).status).toBe("completed");
    expect(searchWeb.mock.calls.length).toBeGreaterThan(searchCount);
    expect(generate.mock.calls[2][0].message).toContain("90 secondes");
    expect(generate.mock.calls[2][0].message).not.toContain("RÔLE : VÉRIFICATEUR INDÉPENDANT ANGUS");
  });

});


describe("ANGUS — bibliography independent from factual sources",()=>{
  const reference={catalog:"crossref" as const,title:"Candidate",url:"https://doi.org/10.1000/test",publishedDate:null,publicationType:"journal-article",attribution:null,license:null,status:"reference-only" as const};
  const source={title:"Verified source",url:"https://example.com/volcanic-gases",content:"Les volcans émettent du CO₂.",score:0.99,publishedDate:null};
  const setup=()=>{
    const mission=createMission({toolIds:["web.search"]});
    mission.title="Les volcans";
    mission.objective="Rechercher des publications scientifiques sur les volcans";
    mission.steps[0].title="Recherche documentaire";
    mission.steps[0].description="Collecter des sources scientifiques.";
    return mission;
  };
  it("stores catalogue candidates separately, never counts them as evidence, and keeps web research",async()=>{
    const mock=createDatabase(setup());
    const provider=createProvider("groq","test",vi.fn().mockResolvedValue("Les volcans émettent du CO₂. [Source 1]"));
    const loadDocumentaryReferences=vi.fn().mockResolvedValue([reference]);
    const searchWeb=vi.fn().mockResolvedValue([source]);
    const loadAIHubServiceContext=vi.fn().mockResolvedValue("DIAGNOSTIC service non autorisé");
    const result=await executeMissionStepWithAI(mock.database,{...input,loadDocumentaryReferences,searchWeb,loadAIHubServiceContext},provider);
    expect(result).toMatchObject({status:"completed",result:{documentaryReferences:[reference],sources:[source]}});
    expect(loadDocumentaryReferences).toHaveBeenCalledTimes(1);
    expect(searchWeb).toHaveBeenCalled();
    expect(loadAIHubServiceContext).not.toHaveBeenCalled();
    expect(provider.generate).toHaveBeenCalledTimes(1);
    expect(provider.generate.mock.calls[0][0].message).not.toContain(reference.url);
    expect(mock.getMission().steps[0].result).toMatchObject({documentaryReferences:[reference]});
  });
  it("does not let metadata substitute for zero factual web sources",async()=>{
    const mock=createDatabase(setup());
    const generate=vi.fn();
    const result=await executeMissionStepWithAI(mock.database,{...input,loadDocumentaryReferences:vi.fn().mockResolvedValue([reference]),searchWeb:vi.fn().mockResolvedValue([])},createProvider("groq","test",generate));
    expect(result).toMatchObject({status:"failed"});
    expect(generate).not.toHaveBeenCalled();
  });
  it("continues after optional catalogue failure",async()=>{
    const mock=createDatabase(setup());
    const result=await executeMissionStepWithAI(mock.database,{...input,loadDocumentaryReferences:vi.fn().mockRejectedValue(new Error("quota")),searchWeb:vi.fn().mockResolvedValue([source])},createProvider("groq","test",vi.fn().mockResolvedValue("Les volcans émettent du CO₂. [Source 1]")));
    expect(result).toMatchObject({status:"completed"});
  });
});
