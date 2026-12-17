import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import {
  listInstallationRepositories,
} from "./github-repositories.js";
import type {
  GitHubAppEnvironment,
} from "./github-app-auth.js";

interface GitHubRepositoryRouteEnvironment
  extends GitHubAppEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase;
}

const ROUTE_PATH = "/api/v1/github/repositories";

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

export async function handleGitHubRepositoryRequest(
  request: Request,
  env: GitHubRepositoryRouteEnvironment
): Promise<Response | null> {
  const url = new URL(request.url);

  if (url.pathname !== ROUTE_PATH) {
    return null;
  }

  if (request.method !== "GET") {
    return jsonError(
      "METHOD_NOT_ALLOWED",
      "Méthode non autorisée.",
      405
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
    const repositories =
      await listInstallationRepositories(env);

    return Response.json({
      status: "success",
      repositories,
      metadata: {
        count: repositories.length,
        source: "github_app_installation",
        readOnly: true,
      },
    });
    } catch (error) {
    console.error(
      "[ANGUS] GitHub repository discovery failed:",
      error instanceof Error
        ? `${error.name}: ${error.message.slice(0, 200)}`
        : "Unknown error"
    );

    return jsonError(
      "GITHUB_DISCOVERY_UNAVAILABLE",
      "Impossible de récupérer les dépôts accessibles via GitHub.",
      502
    );
  }
}