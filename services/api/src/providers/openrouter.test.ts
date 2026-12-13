
import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenRouterProvider } from "./openrouter.js";
describe("OpenRouterProvider", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("expose son identifiant et le modèle configuré", () => {
    const provider = new OpenRouterProvider(
      "test-api-key",
      "openai/gpt-4o-mini"
    );

    expect(provider.id).toBe("openrouter");
    expect(provider.model).toBe("openai/gpt-4o-mini");
  });

  it("refuse une clé API vide", () => {
    expect(
      () => new OpenRouterProvider("", "test-model")
    ).toThrow("OpenRouter API key is required");
  });

  it("refuse un modèle vide", () => {
    expect(
      () => new OpenRouterProvider("test-api-key", " ")
    ).toThrow("OpenRouter model is required");
  });

  it("envoie la demande et retourne la réponse", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "Réponse de test",
              },
            },
          ],
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
          },
        }
      )
    );

    vi.stubGlobal("fetch", fetchMock);

    const provider = new OpenRouterProvider(
      "test-api-key",
      "openai/gpt-4o-mini"
    );

    const result = await provider.generate({
      message: "Bonjour ANGUS",
      skills: [
        {
          name: "Organisation",
          description: "Organise les tâches.",
          instructions: "Classe les priorités.",
        },
      ],
    });

    expect(result).toBe("Réponse de test");
    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];

    expect(url).toBe(
      "https://openrouter.ai/api/v1/chat/completions"
    );
    expect(options.headers.Authorization).toBe(
      "Bearer test-api-key"
    );

    const body = JSON.parse(options.body);

    expect(body.model).toBe("openai/gpt-4o-mini");
    expect(body.messages[1].content).toBe("Bonjour ANGUS");
    expect(body.messages[0].content).toContain(
      "Classe les priorités."
    );
  });

    it("signale une erreur lorsque OpenRouter répond en échec", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("Erreur", { status: 500 })
      )
    );

    const provider = new OpenRouterProvider(
      "test-api-key",
      "test-model"
    );

    await expect(
      provider.generate({
        message: "Test",
        skills: [],
      })
    ).rejects.toMatchObject({
      provider: "openrouter",
      status: 500,
    });
  });

  it("signale le dépassement du quota OpenRouter", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("Rate limit exceeded", { status: 429 })
      )
    );

    const provider = new OpenRouterProvider(
      "test-api-key",
      "test-model"
    );

    await expect(
      provider.generate({
        message: "Test",
        skills: [],
      })
    ).rejects.toMatchObject({
      provider: "openrouter",
      status: 429,
    });
  });

  it("refuse une réponse vide", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ choices: [] }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
            },
          }
        )
      )
    );

    const provider = new OpenRouterProvider(
      "test-api-key",
      "test-model"
    );

    await expect(
      provider.generate({
        message: "Test",
        skills: [],
      })
    ).rejects.toThrow("OpenRouter returned an empty response");
  });
  it("utilise le mode de planification de mission", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '{"title":"Planning","steps":[]}',
              },
            },
          ],
        }),
        { status: 200 }
      )
    );

    vi.stubGlobal("fetch", fetchMock);

    const provider = new OpenRouterProvider(
      "test-api-key",
      "test-model"
    );

    const result = await provider.generate({
      message: "Organise mon projet",
      mode: "mission_plan",
      skills: [
        {
          id: "organisation",
          name: "Organisation",
          description: "Organise les tâches.",
          instructions: "Classe les priorités.",
        },
      ],
    });

    expect(result).toContain('"title"');

    const body = JSON.parse(
      fetchMock.mock.calls[0][1].body
    );

    expect(body.messages[0].content).toContain(
      "MODE PLANIFICATION DE MISSION"
    );
    expect(body.messages[0].content).toContain(
      "organisation"
    );
    
expect(body.messages[0].content).toContain(
  "Chaque étape contient uniquement : title, description, skillIds, dependsOn."
);
expect(body.messages[0].content).toContain(
  "dependsOn contient uniquement des indices numériques d'étapes précédentes, commençant à zéro."
);
expect(body.messages[0].content).toContain(
  "Ne génère aucun toolId"
);

  });
});
