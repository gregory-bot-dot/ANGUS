import { afterEach, describe, expect, it, vi } from "vitest";
import { generateGroqResponse } from "./groq.js";
import { ProviderError } from "./providers/provider-error.js";

describe("ANGUS — Groq et compétences", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("transmet toutes les compétences sélectionnées au moteur IA", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "Voici le résultat.",
              },
            },
          ],
        }),
        { status: 200 }
      )
    );

    vi.stubGlobal("fetch", fetchMock);

    await generateGroqResponse(
      "Recherche puis rédige un document",
      "test-api-key",
      [
        {
          name: "Recherche",
          description: "Analyse les informations.",
          instructions: "Vérifie les faits.",
        },
        {
          name: "Rédaction",
          description: "Prépare des textes.",
          instructions: "Rédige un brouillon.",
        },
      ]
    );

    const body = JSON.parse(
      fetchMock.mock.calls[0][1].body as string
    );

    const prompt = body.messages[0].content;

    expect(prompt).toContain("Recherche");
    expect(prompt).toContain("Vérifie les faits.");
    expect(prompt).toContain("Rédaction");
    expect(prompt).toContain("Rédige un brouillon.");
  });

  it("impose la prudence factuelle sur les données externes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: "Réponse." } }] }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);
    await generateGroqResponse("Analyse ce produit", "test-api-key");
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    const prompt = body.messages[0].content;
    expect(prompt).toContain("ne les complète pas par des suppositions");
    expect(prompt).toContain("Un préfixe de code-barres ne permet pas");
    expect(prompt).toContain("300–379 correspond à GS1 France");
    expect(prompt).toContain("400–440 correspond à GS1 Germany");
    expect(prompt).toContain("Le préfixe 304 relève donc de GS1 France");
    expect(prompt).toContain("sans source fiable qui la confirme");
    expect(prompt).toContain("sans données nutritionnelles suffisantes");
  });

  it("ne transmet pas de compétence non sélectionnée", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "Recherche terminée.",
              },
            },
          ],
        }),
        { status: 200 }
      )
    );

    vi.stubGlobal("fetch", fetchMock);

    await generateGroqResponse(
      "Recherche une information",
      "test-api-key",
      [
        {
          name: "Recherche",
          description: "Analyse.",
          instructions: "Recherche uniquement.",
        },
      ]
    );

    const body = JSON.parse(
      fetchMock.mock.calls[0][1].body as string
    );

    const prompt = body.messages[0].content;

    expect(prompt).toContain("Recherche uniquement.");
    expect(prompt).not.toContain("Rédaction");
  });

  it("utilise le nouveau format de planification de mission", async () => {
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

    await generateGroqResponse(
      "Organise mon projet",
      "test-api-key",
      [
        {
          id: "organisation",
          name: "Organisation",
          description: "Organise les tâches.",
          instructions: "Classe les priorités.",
        },
      ],
      "mission_plan"
    );

    const body = JSON.parse(
      fetchMock.mock.calls[0][1].body as string
    );

    const prompt = body.messages[0].content;

    expect(prompt).toContain("MODE PLANIFICATION DE MISSION");
    expect(prompt).toContain(
      "Chaque étape contient uniquement : title, description, skillIds, dependsOn."
    );
    expect(prompt).toContain(
      "dependsOn contient uniquement des indices numériques d'étapes précédentes, commençant à zéro."
    );
    expect(prompt).toContain("Ne génère aucun toolId");
  });
  it("transmet uniquement les outils fournis dans le prompt", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "Action proposée." } }],
        }),
        { status: 200 }
      )
    );

    vi.stubGlobal("fetch", fetchMock);

    await generateGroqResponse(
      "Mets la mission en pause",
      "test-api-key",
      [],
      "conversation",
      [
        {
          id: "mission.pause",
          name: "Mettre en pause",
          description: "Met une mission en pause.",
        },
      ]
    );

    const body = JSON.parse(
      fetchMock.mock.calls[0][1].body as string
    );
    const prompt = body.messages[0].content;

    expect(prompt).toContain("OUTILS AUTORISÉS PAR LE SERVEUR");
    expect(prompt).toContain("mission.pause");
    expect(prompt).toContain("Mettre en pause");
    expect(prompt).not.toContain("mission.cancel");
expect(prompt).toContain(
  "La présence d'un outil dans la liste ne t'autorise jamais à l'exécuter."
);
  });
  it("remonte une erreur structurée lorsque Groq dépasse son quota", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("Rate limit exceeded", { status: 429 })
    );

    vi.stubGlobal("fetch", fetchMock);

    await expect(
      generateGroqResponse("Bonjour ANGUS", "test-api-key")
    ).rejects.toMatchObject({
      provider: "groq",
      status: 429,
    });
  });

  it("impose le format structuré des propositions sans autoriser leur exécution", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "Réponse de test.",
              },
            },
          ],
        }),
        { status: 200 }
      )
    );

    vi.stubGlobal("fetch", fetchMock);

    await generateGroqResponse(
      "Mets ma mission en pause",
      "test-api-key",
      [],
      "conversation",
      [
        {
          id: "mission.pause",
          name: "Mettre en pause",
          description: "Met une mission en pause.",
        },
      ]
    );

    const body = JSON.parse(
      fetchMock.mock.calls[0][1].body as string
    );
    const prompt = body.messages[0].content;

    expect(prompt).toContain("ANGUS_ACTION_PROPOSAL");
    expect(prompt).toContain("type doit être action_proposal.");
expect(prompt).toContain(
  "toolId doit être l'identifiant exact d'un outil fourni par le serveur."
);
    expect(prompt).toContain(
      "l'utilisateur doit encore approuver"
    );
    expect(prompt).toContain(
      "Ne prétends jamais avoir exécuté une action."
    );
  });

});