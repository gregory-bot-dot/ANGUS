
import {
  createGitHubInstallationToken,
  type GitHubAppEnvironment,
} from "./github-app-auth.js";

export interface GitHubRepository {
  id: number;
  name: string;
  fullName: string;
  description: string | null;
  private: boolean;
  archived: boolean;
  disabled: boolean;
  htmlUrl: string;
  defaultBranch: string;
  updatedAt: string | null;
}

interface GitHubRepositoryResponse {
  id?: unknown;
  name?: unknown;
  full_name?: unknown;
  description?: unknown;
  private?: unknown;
  archived?: unknown;
  disabled?: unknown;
  html_url?: unknown;
  default_branch?: unknown;
  updated_at?: unknown;
}

interface GitHubInstallationRepositoriesResponse {
  total_count?: unknown;
  repositories?: unknown;
}

const GITHUB_API = "https://api.github.com";
const PER_PAGE = 100;
const MAX_PAGES = 10;

function parseRepository(
  value: unknown
): GitHubRepository | null {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return null;
  }

  const repository = value as GitHubRepositoryResponse;

  if (
    typeof repository.id !== "number" ||
    !Number.isSafeInteger(repository.id) ||
    typeof repository.name !== "string" ||
    typeof repository.full_name !== "string" ||
    typeof repository.private !== "boolean" ||
    typeof repository.archived !== "boolean" ||
    typeof repository.html_url !== "string" ||
    typeof repository.default_branch !== "string"
  ) {
    return null;
  }

  return {
    id: repository.id,
    name: repository.name,
    fullName: repository.full_name,
    description:
      typeof repository.description === "string"
        ? repository.description
        : null,
    private: repository.private,
    archived: repository.archived,
    disabled: repository.disabled === true,
    htmlUrl: repository.html_url,
    defaultBranch: repository.default_branch,
    updatedAt:
      typeof repository.updated_at === "string"
        ? repository.updated_at
        : null,
  };
}

export async function listInstallationRepositories(
  env: GitHubAppEnvironment,
  fetcher: typeof fetch = fetch
): Promise<GitHubRepository[]> {
  const { token } = await createGitHubInstallationToken(
    env,
    fetcher
  );

  const repositories: GitHubRepository[] = [];

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url = new URL(
      "/installation/repositories",
      GITHUB_API
    );

    url.searchParams.set("per_page", String(PER_PAGE));
    url.searchParams.set("page", String(page));

    const response = await fetcher(url.toString(), {
      method: "GET",
      headers: {
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "ANGUS-GitHub-App",
},
    });

    if (!response.ok) {
      throw new Error(
        `GitHub repository listing failed (${response.status})`
      );
    }

    const data =
      await response.json() as GitHubInstallationRepositoriesResponse;

    if (!Array.isArray(data.repositories)) {
      throw new Error(
        "GitHub returned an invalid repository listing"
      );
    }

    for (const item of data.repositories) {
      const repository = parseRepository(item);

      if (!repository) {
        throw new Error(
          "GitHub returned an invalid repository entry"
        );
      }

      repositories.push(repository);
    }

    if (data.repositories.length < PER_PAGE) {
      return repositories;
    }
  }

  throw new Error(
    "GitHub repository listing exceeded the supported page limit"
  );
}
