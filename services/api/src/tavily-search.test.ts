import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  searchWithTavily,
  TavilySearchError,
} from "./tavily-search.js";
import type { ProviderConnectionDatabase } from "./provider-connection-store.js";

const mocks = vi.hoisted(() => ({
  listProviderConnections: vi.fn(),
  getProviderConnectionSecret: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("./provider-connection-store.js", () => ({
  listProviderConnections: mocks.listProviderConnections,
  getProviderConnectionSecret: mocks.getProviderConnectionSecret,
}));

const database = {} as ProviderConnectionDatabase;
const environment = {
  AI_PROVIDER_ENCRYPTION_KEY: "A".repeat(43),
};

const activeConnection = {
  id: "connection-1",
  providerId: "tavily",
  status: "active",
  lastTestStatus: "success",
};

describe("tavily-search", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", mocks.fetch);

    mocks.listProviderConnections.mockResolvedValue([
      activeConnection,
    ]);

    mocks.getProviderConnectionSecret.mockResolvedValue(
      "tavily-test-api-key",
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("effectue une recherche et normalise les résultats", async () => {
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              title: "Résultat de test",
              url: "https://example.com",
              content: "Contenu de la page.",
              score: 0.95,
              published_date: "2026-12-19",
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const results = await searchWithTavily(
      database,
      "user-1",
      environment,
      "  Recherche ANGUS  ",
      { includeDomains: ["quimper.bzh", "quimper.fr"] },
    );

    expect(results).toEqual([
      {
        title: "Résultat de test",
        url: "https://example.com",
        content: "Contenu de la page.",
        score: 0.95,
        publishedDate: "2026-12-19",
      },
    ]);

    expect(mocks.fetch).toHaveBeenCalledOnce();

    const request = JSON.parse(
      mocks.fetch.mock.calls[0][1].body,
    );

    expect(mocks.fetch.mock.calls[0][1].headers.Authorization).toBe(
      "Bearer tavily-test-api-key",
    );
    expect(request).not.toHaveProperty("api_key");
    expect(request.query).toBe("Recherche ANGUS");
    expect(request.include_domains).toEqual(["quimper.bzh", "quimper.fr"]);
    expect(request.search_depth).toBe("basic");
    expect(request.max_results).toBe(3);
  });

  it("refuse une recherche vide", async () => {
    await expect(
      searchWithTavily(
        database,
        "user-1",
        environment,
        "   ",
      ),
    ).rejects.toMatchObject({
      code: "INVALID_QUERY",
    });

    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("refuse une recherche trop longue", async () => {
    await expect(
      searchWithTavily(
        database,
        "user-1",
        environment,
        "A".repeat(1001),
      ),
    ).rejects.toMatchObject({
      code: "INVALID_QUERY",
    });
  });

  it("refuse si le chiffrement n'est pas configuré", async () => {
    await expect(
      searchWithTavily(
        database,
        "user-1",
        {},
        "Recherche test",
      ),
    ).rejects.toMatchObject({
      code: "NOT_CONFIGURED",
    });
  });

  it("refuse si Tavily n'est pas actif et vérifié", async () => {
    mocks.listProviderConnections.mockResolvedValue([]);

    await expect(
      searchWithTavily(
        database,
        "user-1",
        environment,
        "Recherche test",
      ),
    ).rejects.toMatchObject({
      code: "NOT_ACTIVE",
    });

    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("signale un refus de clé API", async () => {
    mocks.fetch.mockResolvedValue(
      new Response("Unauthorized", { status: 401 }),
    );

    await expect(
      searchWithTavily(
        database,
        "user-1",
        environment,
        "Recherche test",
      ),
    ).rejects.toMatchObject({
      code: "NOT_CONFIGURED",
    });
  });

  it("signale une limite de quota Tavily", async () => {
    mocks.fetch.mockResolvedValue(
      new Response("Rate limited", { status: 429 }),
    );

    await expect(
      searchWithTavily(
        database,
        "user-1",
        environment,
        "Recherche test",
      ),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });

  it("signale une erreur du service Tavily", async () => {
    mocks.fetch.mockResolvedValue(
      new Response("Server error", { status: 500 }),
    );

    await expect(
      searchWithTavily(
        database,
        "user-1",
        environment,
        "Recherche test",
      ),
    ).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
  });
});