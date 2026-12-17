
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createGitHubInstallationToken: vi.fn(),
}));

vi.mock("./github-app-auth.js", () => ({
  createGitHubInstallationToken:
    mocks.createGitHubInstallationToken,
}));

import { listInstallationRepositories } from "./github-repositories.js";

const env = {
  GITHUB_APP_ID: "123456",
  GITHUB_INSTALLATION_ID: "987654",
  GITHUB_APP_PRIVATE_KEY: "test-key",
};

function repository(id: number) {
  return {
    id,
    name: `repo-${id}`,
    full_name: `gregory-bot-dot/repo-${id}`,
    description: "Test repository",
    private: true,
    archived: false,
    disabled: false,
    html_url: `https://github.com/gregory-bot-dot/repo-${id}`,
    default_branch: "main",
    updated_at: "2026-12-17T10:00:00Z",
  };
}

function createFetcher(
  responses: Array<{
    status?: number;
    body: unknown;
  }>
) {
  const fetcher = vi.fn(async () => {
    const next = responses.shift();

    if (!next) {
      throw new Error("Unexpected fetch request");
    }

    return Response.json(next.body, {
      status: next.status ?? 200,
    });
  });

  return fetcher as unknown as typeof fetch;
}

describe("GitHub repository discovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.createGitHubInstallationToken.mockResolvedValue({
      token: "temporary-token",
      expiresAt: "2026-12-17T11:00:00Z",
    });
  });

  it("obtient un jeton temporaire avant de lister les dépôts", async () => {
    const fetcher = createFetcher([
      { body: { total_count: 0, repositories: [] } },
    ]);

    const result = await listInstallationRepositories(
      env,
      fetcher
    );

    expect(result).toEqual([]);
    expect(mocks.createGitHubInstallationToken)
      .toHaveBeenCalledWith(env, fetcher);
  });

  it("convertit les dépôts GitHub dans le format ANGUS", async () => {
    const fetcher = createFetcher([
      {
        body: {
          total_count: 1,
          repositories: [repository(42)],
        },
      },
    ]);

    const result = await listInstallationRepositories(
      env,
      fetcher
    );

    expect(result).toEqual([
      {
        id: 42,
        name: "repo-42",
        fullName: "gregory-bot-dot/repo-42",
        description: "Test repository",
        private: true,
        archived: false,
        disabled: false,
        htmlUrl: "https://github.com/gregory-bot-dot/repo-42",
        defaultBranch: "main",
        updatedAt: "2026-12-17T10:00:00Z",
      },
    ]);
  });

  it("demande les dépôts par pages de 100", async () => {
    const firstPage = Array.from(
      { length: 100 },
      (_, index) => repository(index + 1)
    );

    const fetcher = createFetcher([
      {
        body: {
          total_count: 101,
          repositories: firstPage,
        },
      },
      {
        body: {
          total_count: 101,
          repositories: [repository(101)],
        },
      },
    ]);

    const result = await listInstallationRepositories(
      env,
      fetcher
    );

    expect(result).toHaveLength(101);
    expect(fetcher).toHaveBeenCalledTimes(2);

    const firstUrl = new URL(
      vi.mocked(fetcher).mock.calls[0][0] as string
    );
    const secondUrl = new URL(
      vi.mocked(fetcher).mock.calls[1][0] as string
    );

    expect(firstUrl.searchParams.get("page")).toBe("1");
    expect(secondUrl.searchParams.get("page")).toBe("2");
    expect(firstUrl.searchParams.get("per_page")).toBe("100");
  });

  it("transmet le jeton temporaire dans les requêtes GitHub", async () => {
    const fetcher = createFetcher([
      { body: { total_count: 0, repositories: [] } },
    ]);

    await listInstallationRepositories(env, fetcher);

    const options = vi.mocked(fetcher).mock.calls[0][1];

    expect(options?.headers).toEqual(
      expect.objectContaining({
        Authorization: "Bearer temporary-token",
        Accept: "application/vnd.github+json",
      })
    );
  });

  it("refuse une réponse sans tableau repositories", async () => {
    const fetcher = createFetcher([
      { body: { total_count: 1 } },
    ]);

    await expect(
      listInstallationRepositories(env, fetcher)
    ).rejects.toThrow(
      "GitHub returned an invalid repository listing"
    );
  });

  it("refuse une entrée dépôt invalide", async () => {
    const fetcher = createFetcher([
      {
        body: {
          total_count: 1,
          repositories: [{ id: "invalid" }],
        },
      },
    ]);

    await expect(
      listInstallationRepositories(env, fetcher)
    ).rejects.toThrow(
      "GitHub returned an invalid repository entry"
    );
  });

  it("remonte le statut HTTP en cas de refus GitHub", async () => {
    const fetcher = createFetcher([
      {
        status: 403,
        body: { message: "Resource not accessible" },
      },
    ]);

    await expect(
      listInstallationRepositories(env, fetcher)
    ).rejects.toThrow(
      "GitHub repository listing failed (403)"
    );
  });

  it("refuse de tronquer silencieusement une liste trop longue", async () => {
    const fullPage = Array.from(
      { length: 100 },
      (_, index) => repository(index + 1)
    );

    const fetcher = createFetcher(
      Array.from({ length: 10 }, () => ({
        body: {
          total_count: 1500,
          repositories: fullPage,
        },
      }))
    );

    await expect(
      listInstallationRepositories(env, fetcher)
    ).rejects.toThrow(
      "GitHub repository listing exceeded the supported page limit"
    );
  });
});
