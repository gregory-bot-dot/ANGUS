
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import {
  getGitHubRepositoryTree,
  type GitHubTreeEnvironment,
} from "./github-repository-tree.js";

interface GitHubRepositoryTreeRouteEnvironment
  extends GitHubTreeEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase;
}

const ROUTE_PATTERN =
  /^\/api\/v1\/github\/repositories\/([^/]+)\/([^/]+)\/tree$/;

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

export async function handleGitHubRepositoryTreeRequest(
  request: Request,
  env: GitHubRepositoryTreeRouteEnvironment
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

  const fullName = `${owner}/${repository}`;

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
    const result = await getGitHubRepositoryTree(
      env,
      fullName
    );

    return Response.json({
      status: "success",
      ...result,
    });
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "";

    console.error(
      "[ANGUS] GitHub repository tree failed:",
      detail
    );

    if (
      detail.includes("n'est pas autorisé") ||
      detail.includes("invalide")
    ) {
      return jsonError(
        "GITHUB_REPOSITORY_INVALID",
        detail,
        400
      );
    }

    const statusMatch = detail.match(
      /(?:failed|request failed) \((\d{3})\)/
    );

    return jsonError(
      "GITHUB_TREE_UNAVAILABLE",
      "Impossible de récupérer l'arborescence de ce dépôt GitHub.",
      statusMatch ? 502 : 500
    );
  }
}
