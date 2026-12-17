
import {
  createGitHubInstallationToken,
  type GitHubAppEnvironment,
} from "./github-app-auth.js";

export interface GitHubRepositoryEnvironment
  extends GitHubAppEnvironment {
  GITHUB_TARGET_BRANCH?: string;
}

interface GitHubContentResponse {
  sha?: unknown;
}

interface GitHubWriteResponse {
  content?: {
    sha?: unknown;
    path?: unknown;
  };
  commit?: {
    sha?: unknown;
    html_url?: unknown;
  };
}

const OWNER = "gregory-bot-dot";
const REPOSITORY = "ANGUS";
const API_BASE = "https://api.github.com";
const MAX_FILE_LENGTH = 10_000;

function validatePath(path: string): void {
  if (
    !path ||
    path.length > 240 ||
    path.startsWith("/") ||
    path.includes("\\") ||
    path.split("/").some(
      (part) => !part || part === "." || part === ".."
    )
  ) {
    throw new Error("Chemin de fichier invalide.");
  }

  const lower = path.toLowerCase();

  if (
    lower === ".env" ||
    lower.startsWith(".env.") ||
    lower.endsWith(".pem") ||
    lower.endsWith(".key") ||
    lower.includes("secret") ||
    lower.includes("credential") ||
    lower.includes("private-key")
  ) {
    throw new Error("Ce fichier est protégé contre la modification.");
  }
}

function encodeBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

function getTargetBranch(
  env: GitHubRepositoryEnvironment
): string {
  const branch = env.GITHUB_TARGET_BRANCH?.trim();

  if (
    !branch ||
    branch.length > 128 ||
    !/^[A-Za-z0-9._/-]+$/.test(branch) ||
    branch.includes("..") ||
    branch.startsWith("/") ||
    branch.endsWith("/")
  ) {
    throw new Error("Branche GitHub cible absente ou invalide.");
  }

  return branch;
}

async function githubRequest(
  token: string,
  path: string,
  init: RequestInit,
  fetcher: typeof fetch
): Promise<Response> {
  return fetcher(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
}

export async function updateGitHubFile(
  env: GitHubRepositoryEnvironment,
  input: {
    path: string;
    content: string;
    commitMessage: string;
  },
  fetcher: typeof fetch = fetch
): Promise<{
  path: string;
  branch: string;
  commitSha: string;
  commitUrl: string;
  fileSha: string;
}> {
  validatePath(input.path);

  if (
    typeof input.content !== "string" ||
    !input.content.trim() ||
    input.content.length > MAX_FILE_LENGTH
  ) {
    throw new Error("Contenu vide ou supérieur à 10 000 caractères.");
  }

  if (
    typeof input.commitMessage !== "string" ||
    !input.commitMessage.trim() ||
    input.commitMessage.length > 200
  ) {
    throw new Error("Message de commit invalide.");
  }

  const branch = getTargetBranch(env);
  const { token } = await createGitHubInstallationToken(
    env,
    fetcher
  );

  const encodedPath = input.path
    .split("/")
    .map(encodeURIComponent)
    .join("/");

  const endpoint =
    `/repos/${OWNER}/${REPOSITORY}/contents/${encodedPath}`;

  const currentResponse = await githubRequest(
    token,
    `${endpoint}?ref=${encodeURIComponent(branch)}`,
    { method: "GET" },
    fetcher
  );

  let existingSha: string | undefined;

  if (currentResponse.ok) {
    const current = await currentResponse.json() as GitHubContentResponse;

    if (
      typeof current.sha !== "string" ||
      !current.sha.trim()
    ) {
      throw new Error("SHA du fichier GitHub invalide.");
    }

    existingSha = current.sha;
  } else if (currentResponse.status !== 404) {
    throw new Error(
      `Lecture préalable GitHub impossible (${currentResponse.status}).`
    );
  }

  const body = {
    message: input.commitMessage.trim(),
    content: encodeBase64(input.content),
    branch,
    ...(existingSha ? { sha: existingSha } : {}),
  };

  const writeResponse = await githubRequest(
    token,
    endpoint,
    {
      method: "PUT",
      body: JSON.stringify(body),
    },
    fetcher
  );

  if (!writeResponse.ok) {
    throw new Error(
      `Écriture GitHub refusée (${writeResponse.status}).`
    );
  }

  const result = await writeResponse.json() as GitHubWriteResponse;

  if (
    typeof result.content?.sha !== "string" ||
    typeof result.commit?.sha !== "string" ||
    typeof result.commit?.html_url !== "string"
  ) {
    throw new Error("Réponse de commit GitHub invalide.");
  }

  return {
    path: input.path,
    branch,
    fileSha: result.content.sha,
    commitSha: result.commit.sha,
    commitUrl: result.commit.html_url,
  };
}
