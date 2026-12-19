
import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateGroqResponse } from "../groq.js";
import { GroqProvider } from "./groq.js";

vi.mock("../groq.js", () => ({
  generateGroqResponse: vi.fn(),
}));

describe("GroqProvider", () => {
  beforeEach(() => {
    vi.mocked(generateGroqResponse).mockReset();
  });

  it("expose son identifiant et son modèle", () => {
    const provider = new GroqProvider("test-api-key");

    expect(provider.id).toBe("groq");
    expect(provider.model).toBe("openai/gpt-oss-120b");
  });

  it("refuse une clé API vide", () => {
    expect(() => new GroqProvider("")).toThrow(
      "Groq API key is required"
    );
  });

  it("transmet les compétences et les outils au moteur Groq", async () => {
    vi.mocked(generateGroqResponse).mockResolvedValue(
      "Réponse de test"
    );

    const provider = new GroqProvider("test-api-key");

    const request = {
      message: "Organise cette journée",
      skills: [
        {
          name: "Organisation",
          description: "Organise les tâches.",
          instructions: "Classe les priorités.",
        },
      ],
      tools: [
        {
          id: "mission.pause",
          name: "Mettre en pause",
          description: "Met une mission en pause.",
        },
      ],
    };

    const result = await provider.generate(request);

    expect(result).toBe("Réponse de test");
    expect(generateGroqResponse).toHaveBeenCalledWith(
      request.message,
      "test-api-key",
      request.skills,
      undefined,
      request.tools,
      [],
      "openai/gpt-oss-120b",
      [],
      undefined
      []
    );
  });

  it("transmet le mode de planification et une liste vide d'outils", async () => {
    vi.mocked(generateGroqResponse).mockResolvedValue(
      '{"title":"Planning","steps":[]}'
    );

    const provider = new GroqProvider("test-api-key");

    await provider.generate({
      message: "Organise mon projet",
      skills: [],
      mode: "mission_plan",
    });

    expect(generateGroqResponse).toHaveBeenCalledWith(
      "Organise mon projet",
      "test-api-key",
      [],
      "mission_plan",
      [],
      [],
      "openai/gpt-oss-120b",
      [],
      undefined
      []
    );
  });

  it("transmet les images au moteur Groq", async () => {
    vi.mocked(generateGroqResponse).mockResolvedValue(
      "Une photo de paysage."
    );

    const provider = new GroqProvider("test-api-key");

    const images = [
      {
        mimeType: "image/jpeg",
        data: "base64-image-data",
        name: "photo.jpg",
      },
    ];

    await provider.generate({
      message: "Décris cette photo.",
      skills: [],
      mode: "image_analysis",
      images,
    });

    expect(generateGroqResponse).toHaveBeenCalledWith(
      "Décris cette photo.",
      "test-api-key",
      [],
      "image_analysis",
      [],
      [],
      "openai/gpt-oss-120b",
      [],
      undefined
      [],
      undefined
      images
    );
  });
});
