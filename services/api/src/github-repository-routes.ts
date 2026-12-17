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

function getGitHubDiscoveryError(error: unknown): {
  code: string;
  message: string;
} {
  const detail = error instanceof Error ? error.message : "";

  if (detail.includes("GitHub App ID is missing or invalid")) {
    return {
      code: "GITHUB_APP_ID_INVALID",
      message: "Configuration Cloudflare absente ou invalide : GITHUB_APP_ID.",
    };
  }

  if (detail.includes("GitHub installation ID is missing or invalid")) {
    return {
      code: "GITHUB_INSTALLATION_ID_INVALID",
      message: "Configuration Cloudflare absente ou invalide : GITHUB_INSTALLATION_ID.",
    };
  }

  if (detail.includes("GitHub App private key is missing")) {
    return {
      code: "GITHUB_PRIVATE_KEY_MISSING",
      message: "La clé privée GitHub App est absente dans Cloudflare.",
    };
  }

  if (
    detail.includes("private key format") ||
    detail.includes("private key encoding")
  ) {
    return {
      code: "GITHUB_PRIVATE_KEY_INVALID",
      message: "Le format de la clé privée GitHub App est invalide.",
    };
  }

  const tokenFailure = detail.match(
    /GitHub installation token request failed \((\d{3})\)/
  );

  if (tokenFailure) {
  const status = tokenFailure[1];
  const githubMessage = detail.match(
    /GitHub installation token request failed \(\d{3}\): (.{1,180})$/
  )?.[1];

  return {
    code: `GITHUB_TOKEN_HTTP_${status}`,
    message:
      status === "404"
        ? "Installation GitHub introuvable. Vérifie GITHUB_INSTALLATION_ID."
        : status === "401"
          ? "GitHub refuse l'authentification de l'application. Vérifie son ID et sa clé privée."
          : `GitHub refuse la création du jeton.${githubMessage ? ` Motif renvoyé : ${githubMessage}` : " Vérifie les autorisations de l'application."}`,
  };
}

  const listingFailure = detail.match(
    /GitHub repository listing failed \((\d{3})\)/
  );

  if (listingFailure) {
    const status = listingFailure[1];

    return {
      code: `GITHUB_LIST_HTTP_${status}`,
      message:
        status === "403"
          ? "L'installation GitHub n'a pas accès aux dépôts ou aux métadonnées."
          : status === "401"
            ? "Le jeton temporaire GitHub est refusé."
            : "GitHub ne permet pas de récupérer la liste des dépôts.",
    };
  }

  return {
    code: "GITHUB_DISCOVERY_INTERNAL_ERROR",
    message: "Erreur interne pendant la récupération des dépôts GitHub. Vérification nécessaire.",
  };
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
      const diagnostic = getGitHubDiscoveryError(error);

      console.error(
  "[ANGUS] GitHub repository discovery failed:",
  diagnostic.code,
  diagnostic.message
);

      return jsonError(
        diagnostic.code,
        diagnostic.message,
        502
      );
    }
}