import {
  getProviderConnectionSecret,
  listProviderConnections,
  type ProviderConnection,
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

function buildProvider(
  connection: ProviderConnection,
  apiKey: string,
): AIProvider {
  switch (connection.providerId) {
    case "groq":
      return new GroqProvider(apiKey, connection.model || undefined);
    case "openrouter":
      if (!connection.model?.trim()) {
        throw new Error("OpenRouter connection has no model");
      }
      return new OpenRouterProvider(apiKey, connection.model);
    default:
      throw new Error(`Unsupported provider connection: ${connection.providerId}`);
  }
}

export async function createUserAIProviders(
  database: ProviderConnectionDatabase,
  userId: string,
  env: RegistryEnvironment,
): Promise<SelectedAIProviders> {
  const connections = await listProviderConnections(database, userId);

  const eligibleConnections = connections.filter(
    (connection) =>
      connection.status === "active" &&
      connection.lastTestStatus === "success" &&
      connection.providerId !== "tavily",
  );
  const primaryConnection = eligibleConnections.find(
    (connection) => connection.isPrimary,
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

  const primaryKey = await getProviderConnectionSecret(
    database,
    userId,
    primaryConnection.id,
    env.AI_PROVIDER_ENCRYPTION_KEY,
  );

  if (!primaryKey) {
    throw new Error("Primary provider connection was not found");
  }

  const primary = buildProvider(primaryConnection, primaryKey);

  // The connection list is already ordered by priority ASC. Use the first
  // active, tested secondary connection from a different provider.
  const fallbackConnection = eligibleConnections.find(
    (connection) =>
      !connection.isPrimary &&
      connection.providerId !== primaryConnection.providerId,
  );

  let fallback: AIProvider | null = null;

  if (fallbackConnection) {
    const fallbackKey = await getProviderConnectionSecret(
      database,
      userId,
      fallbackConnection.id,
      env.AI_PROVIDER_ENCRYPTION_KEY,
    );

    if (fallbackKey) {
      fallback = buildProvider(fallbackConnection, fallbackKey);
    }
  }

  // Keep legacy Cloudflare secrets as a fallback only when no eligible
  // secondary connection is registered in ANGUS.
  if (!fallback) {
    fallback = primary.id === "groq"
      ? createFallbackProvider(env)
      : primary.id === "openrouter" && env.GROQ_API_KEY?.trim()
        ? new GroqProvider(env.GROQ_API_KEY)
        : null;
  }

  if (fallback?.id === primary.id) {
    fallback = null;
  }

  return { primary, fallback };
}
