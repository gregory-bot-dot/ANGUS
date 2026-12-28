import {
  getProviderConnectionSecret,
  listProviderConnections,
  type ProviderConnectionDatabase,
} from "./provider-connection-store.js";
interface TavilyEnvironment {
  AI_PROVIDER_ENCRYPTION_KEY?: string;
}
interface TavilyApiResult {
  title?: string;
  url?: string;
  content?: string;
  score?: number;
  published_date?: string;
}
interface TavilyApiResponse {
  results?: TavilyApiResult[];
}
export interface TavilySearchResult {
  title: string;
  url: string;
  content: string;
  score: number | null;
  publishedDate: string | null;
}
export interface TavilySearchOptions {
  includeDomains?: string[];
}
export class TavilySearchError extends Error {
  constructor(
    message: string,
    readonly code:
      | "NOT_CONFIGURED"
      | "NOT_ACTIVE"
      | "INVALID_QUERY"
      | "RATE_LIMITED"
      | "UPSTREAM_ERROR"
      | "TIMEOUT",
  ) {
    super(message);
    this.name = "TavilySearchError";
  }
}
export async function searchWithTavily(
  database: ProviderConnectionDatabase,
  userId: string,
  env: TavilyEnvironment,
  query: string,
  options: TavilySearchOptions = {},
): Promise<TavilySearchResult[]> {
  const normalizedQuery = query.trim();
  const includeDomains = [...new Set((options.includeDomains ?? [])
    .map((domain) => domain.trim().toLowerCase())
    .filter((domain) => /^[a-z0-9.-]+$/.test(domain)))];
  if (!normalizedQuery || normalizedQuery.length > 1000) {
    throw new TavilySearchError(
      "La recherche doit contenir entre 1 et 1 000 caractères.",
      "INVALID_QUERY",
    );
  }
  if (!env.AI_PROVIDER_ENCRYPTION_KEY?.trim()) {
    throw new TavilySearchError(
      "Le stockage sécurisé n'est pas configuré.",
      "NOT_CONFIGURED",
    );
  }
  const connections = await listProviderConnections(database, userId);
  const connection = connections.find(
    (item) =>
      item.providerId === "tavily" &&
      item.status === "active" &&
      item.lastTestStatus === "success",
  );
  if (!connection) {
    throw new TavilySearchError(
      "Aucune connexion Tavily active et vérifiée.",
      "NOT_ACTIVE",
    );
  }
  const apiKey = await getProviderConnectionSecret(
    database,
    userId,
    connection.id,
    env.AI_PROVIDER_ENCRYPTION_KEY,
  );
  if (!apiKey) {
    throw new TavilySearchError(
      "La clé API Tavily est introuvable.",
      "NOT_CONFIGURED",
    );
  }
  let response: Response;
  try {
    response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query: normalizedQuery,
        ...(includeDomains.length > 0 ? { include_domains: includeDomains } : {}),
        search_depth: "basic",
        max_results: 3,
        include_answer: false,
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new TavilySearchError(
        "La recherche Tavily a dépassé le délai autorisé.",
        "TIMEOUT",
      );
    }
    throw new TavilySearchError(
      "Impossible de joindre Tavily.",
      "UPSTREAM_ERROR",
    );
  }
  if (response.status === 401 || response.status === 403) {
    throw new TavilySearchError(
      "Tavily a refusé la clé API.",
      "NOT_CONFIGURED",
    );
  }
  if (response.status === 429) {
    throw new TavilySearchError(
      "Le quota ou la limite de requêtes Tavily est atteint.",
      "RATE_LIMITED",
    );
  }
  if (!response.ok) {
    throw new TavilySearchError(
`Erreur Tavily HTTP ${response.status}.`,
      "UPSTREAM_ERROR",
    );
  }
  let data: TavilyApiResponse;
  try {
    data = (await response.json()) as TavilyApiResponse;
  } catch {
    throw new TavilySearchError(
      "La réponse de Tavily est illisible.",
      "UPSTREAM_ERROR",
    );
  }
  if (!Array.isArray(data.results)) {
    throw new TavilySearchError(
      "La réponse de Tavily ne contient pas de résultats valides.",
      "UPSTREAM_ERROR",
    );
  }
  return data.results
    .filter(
      (result) =>
        typeof result.title === "string" &&
        typeof result.url === "string" &&
        typeof result.content === "string",
    )
    .slice(0, 5)
    .map((result) => ({
      title: result.title!.slice(0, 500),
      url: result.url!.slice(0, 2048),
      content: result.content!.slice(0, 6000),
      score:
        typeof result.score === "number" &&
        Number.isFinite(result.score)
          ? result.score
          : null,
      publishedDate:
        typeof result.published_date === "string"
          ? result.published_date.slice(0, 100)
          : null,
    }));
}