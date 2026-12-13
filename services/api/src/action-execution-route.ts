
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import {
  executeApprovedAction,
} from "./action-execution.js";
import type { ApprovalDatabase } from "./action-approvals.js";
import type { ActionHandlerRegistry } from "./action-handler-registry.js";

interface ActionExecutionEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase & ApprovalDatabase;
}

const ROUTE_PATTERN =
  /^\/api\/v1\/action-approvals\/([^/]+)\/execute$/;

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

export async function handleActionExecutionRequest(
  request: Request,
  env: ActionExecutionEnvironment,
  registry: ActionHandlerRegistry
): Promise<Response | null> {
  const url = new URL(request.url);
  const match = url.pathname.match(ROUTE_PATTERN);

  if (!match) {
    return null;
  }

  if (request.method !== "POST") {
    return jsonError(
      "METHOD_NOT_ALLOWED",
      "Méthode non autorisée.",
      405
    );
  }

  const approvalId = match[1];

  if (!approvalId || approvalId.length > 128) {
    return jsonError(
      "INVALID_APPROVAL_ID",
      "Identifiant d'approbation invalide.",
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

  try {
    const result = await executeApprovedAction(
      env.DB,
      registry,
      {
        approvalId,
        userId: identity.userId,
        permissions: context.permissions,
      }
    );

    if (!result.success) {
      return jsonError(
        result.reason === "expired"
          ? "APPROVAL_EXPIRED"
          : "APPROVAL_UNAVAILABLE",
        result.reason === "expired"
          ? "Cette approbation a expiré."
          : "Cette approbation est indisponible ou déjà utilisée.",
        result.reason === "expired" ? 410 : 409
      );
    }

    return Response.json({
      status: "success",
      execution: "executed",
      result: result.result ?? null,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "Permission insuffisante."
    ) {
      return jsonError(
        "FORBIDDEN",
        "Permission insuffisante pour cette action.",
        403
      );
    }

    if (
      error instanceof Error &&
      error.message === "Action inconnue ou non autorisée."
    ) {
      return jsonError(
        "ACTION_NOT_REGISTERED",
        "Cette action ne possède aucun gestionnaire autorisé.",
        409
      );
    }

    return jsonError(
      "ACTION_EXECUTION_FAILED",
      "L'exécution de l'action a échoué.",
      500
    );
  }
}
