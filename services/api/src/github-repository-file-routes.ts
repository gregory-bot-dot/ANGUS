
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import {
  getGitHubRepositoryFile,
  type GitHubFileEnvironment,
} from "./github-repository-file.js";

interface GitHubRepositoryFileRouteEnvironment
  extends GitHubFileEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase;
}

const ROUTE_PATTERN =
  /^\/api\/v1\/github\/repositories\/([^/]+)\/([^/]+)\/file$/;

function jsonError(
  code: string,
  message: string,
  status: number
): Response {
  return Response.json(
    { status: "error", code, message },
    { status }
  );
}

export async function handleGitHubRepositoryFileRequest(
  request: Request,
  env: GitHubRepositoryFileRouteEnvironment
): Promise<Response | null> {
  const url = new URL(request.url);
  const match = url.pathname.match(ROUTE_PATTERN);

  if (!match) {
    return null;
  }

  if (request.method !== "GET") {
    return jsonError(
      "METHOD_NOT_ALLOWED",
      "Méthode non autorisée.",
      405
    );
  }

  let owner: string;
  let repository: string;

  try {
    owner = decodeURIComponent(match[1]);
    repository = decodeURIComponent(match[2]);
  } catch {
    return jsonError(
      "INVALID_REPOSITORY",
      "Identifiant de dépôt invalide.",
      400
    );
  }

  const filePath = url.searchParams.get("path");

  if (!filePath) {
    return jsonError(
      "INVALID_FILE_PATH",
      "Le chemin du fichier est obligatoire.",
      400
    );
  }

  const identity = await authenticateRequest(request, env);

  if (!identity) {
    return jsonError(
      "UNAUTHORIZED",
      "Authentification requise.",
      401
    );
  }

  let context;

  try {
    context = await buildAuthenticatedContext(
      identity,
      env.DB
    );
  } catch {
    return jsonError(
      "PERMISSIONS_UNAVAILABLE",
      "Impossible de vérifier les permissions.",
      503
    );
  }

  if (!context.permissions.includes("read")) {
    return jsonError(
      "FORBIDDEN",
      "La permission de lecture est nécessaire.",
      403
    );
  }

  try {
    const result = await getGitHubRepositoryFile(
      env,
      owner,
      repository,
      filePath
    );

    return Response.json({
      status: "success",
      ...result,
    });
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "";

    console.error(
      "[ANGUS] GitHub repository file failed:",
      detail
    );

    if (
      detail.includes("invalide") ||
      detail.includes("protégé") ||
      detail.includes("n'est pas autorisé")
    ) {
      return jsonError(
        "GITHUB_FILE_INVALID",
        detail,
        400
      );
    }

    if (
      detail.includes("dépasse la limite") ||
      detail.includes("binaire") ||
      detail.includes("encodé en UTF-8")
    ) {
      return jsonError(
        "GITHUB_FILE_UNSUPPORTED",
        detail,
        422
      );
    }

    const statusMatch = detail.match(
      /(?:failed|request failed) \((\d{3})\)/
    );

    return jsonError(
      "GITHUB_FILE_UNAVAILABLE",
      "Impossible de récupérer le contenu de ce fichier GitHub.",
      statusMatch ? 502 : 500
    );
  }
}
