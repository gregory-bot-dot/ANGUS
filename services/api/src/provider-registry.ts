
import {
  getProviderConnectionSecret,
  listProviderConnections,
  type ProviderConnectionDatabase,
} from "./provider-connection-store.js";
import type { ProviderEnvironment } from "./providers/factory.js";
import {
  createAIProvider,
  createFallbackProvider,
} from "./providers/factory.js";
import { GroqProvider } from "./providers/groq.js";
import { OpenRouterProvider } from "./providers/openrouter.js";
import type { AIProvider } from "./providers/types.js";

interface RegistryEnvironment extends ProviderEnvironment {
  AI_PROVIDER_ENCRYPTION_KEY?: string;
}

export interface SelectedAIProviders {
  primary: AIProvider;
  fallback: AIProvider | null;
}

export async function createUserAIProviders(
  database: ProviderConnectionDatabase,
  userId: string,
  env: RegistryEnvironment,
): Promise<SelectedAIProviders> {
  const connections = await listProviderConnections(database, userId);

  const primaryConnection = connections.find(
    (connection) =>
      connection.isPrimary &&
      connection.status === "active" &&
      connection.lastTestStatus === "success",
  );

  if (!primaryConnection) {
    return {
      primary: createAIProvider(env),
      fallback: createFallbackProvider(env),
    };
  }

  if (!env.AI_PROVIDER_ENCRYPTION_KEY?.trim()) {
    throw new Error("Provider encryption is not configured");
  }

  const apiKey = await getProviderConnectionSecret(
    database,
    userId,
    primaryConnection.id,
    env.AI_PROVIDER_ENCRYPTION_KEY,
  );

  if (!apiKey) {
    throw new Error("Primary provider connection was not found");
  }

  let primary: AIProvider;

  switch (primaryConnection.providerId) {
    case "groq":
      primary = new GroqProvider(
        apiKey,
        primaryConnection.model || undefined,
      );
      break;

    case "openrouter":
      if (!primaryConnection.model?.trim()) {
        throw new Error("The primary OpenRouter connection has no model");
      }

      primary = new OpenRouterProvider(
        apiKey,
        primaryConnection.model,
      );
      break;

    default:
      throw new Error(
        `Unsupported primary provider: ${primaryConnection.providerId}`,
      );
  }

  let fallback: AIProvider | null = null;

  if (primary.id === "groq") {
    fallback = createFallbackProvider(env);
  } else if (primary.id === "openrouter" && env.GROQ_API_KEY?.trim()) {
    fallback = new GroqProvider(env.GROQ_API_KEY);
  }

  if (fallback?.id === primary.id) {
    fallback = null;
  }

  return { primary, fallback };
}
