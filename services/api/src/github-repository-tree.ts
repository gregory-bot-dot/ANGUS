
import {
  createGitHubInstallationToken,
  type GitHubAppEnvironment,
} from "./github-app-auth.js";

export interface GitHubTreeEnvironment
  extends GitHubAppEnvironment {}

export interface GitHubTreeEntry {
  path: string;
  type: "file" | "directory";
  size?: number;
}

interface InstallationResponse {
  repositories?: Array<{
    full_name?: unknown;
    default_branch?: unknown;
  }>;
}

interface TreeResponse {
  truncated?: boolean;
  tree?: Array<{
    path?: unknown;
    type?: unknown;
    size?: unknown;
  }>;
}

const API_BASE = "https://api.github.com";
const MAX_ENTRIES = 1500;
const MAX_PAGES = 10;

function validateRepositoryName(value: string): {
  owner: string;
  name: string;
} {
  const match = value.match(
    /^([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)\/([A-Za-z0-9_.-]+)$/
  );

  if (!match) {
    throw new Error("Nom de dépôt GitHub invalide.");
  }

  return {
    owner: match[1],
    name: match[2],
  };
}

function isSafePath(path: string): boolean {
  const lower = path.toLowerCase();
  const segments = lower.split("/");

  return !segments.some((part) =>
    [
      ".env",
      ".secrets",
      "secrets",
      "credentials",
      "node_modules",
      ".wrangler",
    ].includes(part)
  ) &&
    !lower.endsWith(".pem") &&
    !lower.endsWith(".key");
}

async function githubGet(
  token: string,
  path: string,
  fetcher: typeof fetch
): Promise<Response> {
  return fetcher(`${API_BASE}${path}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "ANGUS-GitHub-App",
    },
  });
}

export async function getGitHubRepositoryTree(
  env: GitHubTreeEnvironment,
  repositoryFullName: string,
  fetcher: typeof fetch = fetch
): Promise<{
  repository: string;
  branch: string;
  entries: GitHubTreeEntry[];
  truncated: boolean;
  readOnly: true;
}> {
  const { owner, name } =
    validateRepositoryName(repositoryFullName);

  const { token } = await createGitHubInstallationToken(
    env,
    fetcher
  );

    type InstalledRepository =
    NonNullable<InstallationResponse["repositories"]>[number];

  let installedRepository: InstalledRepository | undefined;

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const response = await githubGet(
      token,
      `/installation/repositories?per_page=100&page=${page}`,
      fetcher
    );

    if (!response.ok) {
      throw new Error(
        `GitHub repository verification failed (${response.status})`
      );
    }

    const data =
      await response.json() as InstallationResponse;

    if (!Array.isArray(data.repositories)) {
      throw new Error(
        "Réponse GitHub invalide pendant la vérification du dépôt."
      );
    }

        installedRepository = data.repositories.find(
      (repository) =>
        typeof repository.full_name === "string" &&
        repository.full_name.toLowerCase() ===
          repositoryFullName.toLowerCase()
    );

    if (installedRepository) break;

    if (data.repositories.length < 100) break;
  }

  if (!installedRepository) {
    throw new Error(
      "Ce dépôt n'est pas autorisé dans l'installation GitHub ANGUS."
    );
  }

  const branch = installedRepository.default_branch;

  if (
    typeof branch !== "string" ||
    !branch.trim() ||
    branch.length > 255
  ) {
    throw new Error("Branche principale GitHub invalide.");
  }

  const treeResponse = await githubGet(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    fetcher
  );

  if (!treeResponse.ok) {
    throw new Error(
      `GitHub tree request failed (${treeResponse.status})`
    );
  }

  const tree =
    await treeResponse.json() as TreeResponse;

  if (!Array.isArray(tree.tree)) {
    throw new Error(
      "GitHub a retourné une arborescence invalide."
    );
  }

  const entries: GitHubTreeEntry[] = [];

  for (const item of tree.tree) {
    if (
      typeof item.path !== "string" ||
      !item.path.trim() ||
      !isSafePath(item.path)
    ) {
      continue;
    }

    if (item.type !== "blob" && item.type !== "tree") {
      continue;
    }

    entries.push({
      path: item.path,
      type: item.type === "tree" ? "directory" : "file",
      ...(typeof item.size === "number"
        ? { size: item.size }
        : {}),
    });

    if (entries.length >= MAX_ENTRIES) break;
  }

  return {
    repository: repositoryFullName,
    branch,
    entries,
    truncated:
      tree.truncated === true ||
      entries.length >= MAX_ENTRIES,
    readOnly: true,
  };
}
