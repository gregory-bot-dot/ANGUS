import type { AIProvider } from "./types.js";
import { GroqProvider } from "./groq.js";

export interface ProviderEnvironment {
  GROQ_API_KEY?: string;
}

export function createAIProvider(
  env: ProviderEnvironment
): AIProvider {
  if (env.GROQ_API_KEY?.trim()) {
    return new GroqProvider(env.GROQ_API_KEY);
  }

  throw new Error("No AI provider is configured");
}