import { describe, expect, it } from "vitest";
import {
  createAIProvider,
  createFallbackProvider,
} from "./factory.js";
describe("createAIProvider", () => {
  it("sélectionne Groq lorsque la clé est configurée", () => {
    const provider = createAIProvider({
      GROQ_API_KEY: "test-api-key",
    });
    expect(provider.id).toBe("groq");
    expect(provider.model).toBe("openai/gpt-oss-120b");
  });
  it("sélectionne OpenRouter lorsque Groq est absent", () => {
    const provider = createAIProvider({
      OPENROUTER_API_KEY: "openrouter-test-key",
      OPENROUTER_MODEL: "openai/gpt-4o-mini",
    });
    expect(provider.id).toBe("openrouter");
    expect(provider.model).toBe("openai/gpt-4o-mini");
  });
  it("privilégie Groq lorsque les deux fournisseurs sont configurés", () => {
    const provider = createAIProvider({
      GROQ_API_KEY: "groq-test-key",
      OPENROUTER_API_KEY: "openrouter-test-key",
      OPENROUTER_MODEL: "openai/gpt-4o-mini",
    });
    expect(provider.id).toBe("groq");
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
  it("refuse OpenRouter sans modèle", () => {
    expect(() =>
      createAIProvider({
        OPENROUTER_API_KEY: "openrouter-test-key",
      })
    ).toThrow("No AI provider is configured");
  });
});
describe("createFallbackProvider", () => {
  it("crée OpenRouter comme fournisseur de secours", () => {
    const provider = createFallbackProvider({
      GROQ_API_KEY: "groq-test-key",
      OPENROUTER_API_KEY: "openrouter-test-key",
      OPENROUTER_MODEL: "openai/gpt-4o-mini",
    });
    expect(provider?.id).toBe("openrouter");
    expect(provider?.model).toBe("openai/gpt-4o-mini");
  });
  it("ne crée aucun secours sans clé Groq", () => {
    const provider = createFallbackProvider({
      OPENROUTER_API_KEY: "openrouter-test-key",
      OPENROUTER_MODEL: "openai/gpt-4o-mini",
    });
    expect(provider).toBeNull();
  });
  it("ne crée aucun secours sans clé OpenRouter", () => {
    const provider = createFallbackProvider({
      GROQ_API_KEY: "groq-test-key",
      OPENROUTER_MODEL: "openai/gpt-4o-mini",
    });
    expect(provider).toBeNull();
  });
  it("ne crée aucun secours sans modèle OpenRouter", () => {
    const provider = createFallbackProvider({
      GROQ_API_KEY: "groq-test-key",
      OPENROUTER_API_KEY: "openrouter-test-key",
    });
    expect(provider).toBeNull();
  });
});