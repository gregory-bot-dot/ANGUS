
import type { AIProvider } from "./types.js";
import { GroqProvider } from "./groq.js";
import { OpenRouterProvider } from "./openrouter.js";

export interface ProviderEnvironment {
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
}

export function createAIProvider(
  env: ProviderEnvironment
): AIProvider {
  // Groq reste le fournisseur principal.
  if (env.GROQ_API_KEY?.trim()) {
    return new GroqProvider(env.GROQ_API_KEY);
  }

  // OpenRouter est disponible en second choix.
  if (
    env.OPENROUTER_API_KEY?.trim() &&
    env.OPENROUTER_MODEL?.trim()
  ) {
    return new OpenRouterProvider(
      env.OPENROUTER_API_KEY,
      env.OPENROUTER_MODEL
    );
  }

  throw new Error("No AI provider is configured");
}
export function createFallbackProvider(
  env: ProviderEnvironment
): AIProvider | null {
  if (!env.GROQ_API_KEY?.trim()) {
    return null;
  }

  if (
    !env.OPENROUTER_API_KEY?.trim() ||
    !env.OPENROUTER_MODEL?.trim()
  ) {
    return null;
  }

  return new OpenRouterProvider(
    env.OPENROUTER_API_KEY,
    env.OPENROUTER_MODEL
  );
}
