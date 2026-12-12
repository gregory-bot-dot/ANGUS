import { afterEach, describe, expect, it, vi } from "vitest";
import { generateGroqResponse } from "./groq.js";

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
});