
import {
  createGitHubInstallationToken,
  type GitHubAppEnvironment,
} from "./github-app-auth.js";

export interface GitHubFileEnvironment
  extends GitHubAppEnvironment {}

interface InstallationResponse {
  repositories?: Array<{
    full_name?: unknown;
    default_branch?: unknown;
  }>;
}

interface GitHubContentResponse {
  type?: unknown;
  name?: unknown;
  path?: unknown;
  size?: unknown;
  encoding?: unknown;
  content?: unknown;
}

const API_BASE = "https://api.github.com";
const MAX_PAGES = 10;
const MAX_FILE_BYTES = 200_000;

function validateRepository(owner: string, name: string): void {
  if (
    !/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(owner) ||
    !/^[A-Za-z0-9_.-]+$/.test(name)
  ) {
    throw new Error("Nom de dépôt GitHub invalide.");
  }
}

function validateFilePath(path: string): string {
  if (
    !path ||
    path.length > 1024 ||
    path.startsWith("/") ||
    path.includes("\\") ||
    path.includes("\0")
  ) {
    throw new Error("Chemin de fichier invalide.");
  }

  const segments = path.split("/");

  if (
    segments.some((segment) =>
      !segment ||
      segment === "." ||
      segment === ".." ||
      segment.length > 255
    )
  ) {
    throw new Error("Chemin de fichier invalide.");
  }

  const lower = path.toLowerCase();

  const forbiddenNames = [
    ".env",
    ".secrets",
    "secrets",
    "credentials",
    "node_modules",
    ".wrangler",
    ".git",
  ];

  if (
    segments.some((segment) =>
      forbiddenNames.includes(segment.toLowerCase())
    ) ||
    segments.some((segment) =>
      segment.toLowerCase().startsWith(".env.")
    ) ||
    /\.(pem|key|p12|pfx)$/i.test(lower)
  ) {
    throw new Error("Ce fichier est protégé et ne peut pas être consulté.");
  }

  return path;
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

export async function getGitHubRepositoryFile(
  env: GitHubFileEnvironment,
  owner: string,
  name: string,
  requestedPath: string,
  fetcher: typeof fetch = fetch
): Promise<{
  repository: string;
  branch: string;
  path: string;
  name: string;
  size: number;
  content: string;
  readOnly: true;
}> {
  validateRepository(owner, name);
  const path = validateFilePath(requestedPath);
  const fullName = `${owner}/${name}`;

  const { token } = await createGitHubInstallationToken(
    env,
    fetcher
  );

  let installedRepository:
    | NonNullable<InstallationResponse["repositories"]>[number]
    | undefined;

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
      throw new Error("Réponse GitHub invalide.");
    }

    installedRepository = data.repositories.find(
      (repository) =>
        typeof repository.full_name === "string" &&
        repository.full_name.toLowerCase() ===
          fullName.toLowerCase()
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

  const encodedPath = path
    .split("/")
    .map(encodeURIComponent)
    .join("/");

  const response = await githubGet(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
    fetcher
  );

  if (!response.ok) {
    throw new Error(
      `GitHub file request failed (${response.status})`
    );
  }

  const file =
    await response.json() as GitHubContentResponse;

  if (
    file.type !== "file" ||
    file.encoding !== "base64" ||
    typeof file.content !== "string" ||
    typeof file.size !== "number" ||
    file.size < 0
  ) {
    throw new Error(
      "GitHub n'a pas retourné un fichier texte exploitable."
    );
  }

  if (file.size > MAX_FILE_BYTES) {
    throw new Error(
      "Ce fichier dépasse la limite de lecture de 200 Ko."
    );
  }

  const binary = atob(file.content.replace(/\s/g, ""));
  const bytes = Uint8Array.from(
    binary,
    (character) => character.charCodeAt(0)
  );

  if (bytes.length > MAX_FILE_BYTES) {
    throw new Error(
      "Ce fichier dépasse la limite de lecture de 200 Ko."
    );
  }

  let content: string;

  try {
    content = new TextDecoder("utf-8", {
      fatal: true,
    }).decode(bytes);
  } catch {
    throw new Error(
      "Ce fichier semble être binaire ou n'est pas encodé en UTF-8."
    );
  }

  if (content.includes("\0")) {
    throw new Error(
      "Ce fichier semble être binaire et ne peut pas être affiché."
    );
  }

  return {
    repository: fullName,
    branch,
    path,
    name: path.split("/").pop() || path,
    size: bytes.length,
    content,
    readOnly: true,
  };
}
