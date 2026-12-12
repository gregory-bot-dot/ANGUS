
import { describe, expect, it } from "vitest";
import { createAIProvider } from "./factory.js";

describe("createAIProvider", () => {
  it("sélectionne Groq lorsque la clé est configurée", () => {
    const provider = createAIProvider({
      GROQ_API_KEY: "test-api-key",
    });

    expect(provider.id).toBe("groq");
    expect(provider.model).toBe("openai/gpt-oss-120b");
  });

  it("refuse de démarrer sans fournisseur configuré", () => {
    expect(() => createAIProvider({})).toThrow(
      "No AI provider is configured"
    );
  });

  it("refuse une clé Groq composée uniquement d'espaces", () => {
    expect(() =>
      createAIProvider({
        GROQ_API_KEY: "   ",
      })
    ).toThrow("No AI provider is configured");
  });
});
