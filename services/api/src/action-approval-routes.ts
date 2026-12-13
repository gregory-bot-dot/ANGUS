
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import {
  createActionApproval,
  decideActionApproval,
  type ApprovalDatabase,
  type JsonValue,
} from "./action-approvals.js";

interface ActionApprovalEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase & ApprovalDatabase;
}

const API_PREFIX = "/api/v1";
const BASE_PATH = `${API_PREFIX}/action-approvals`;
const MAX_REQUEST_BYTES = 40 * 1024;
const TOOL_ID_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;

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

function hasActionPermission(
  permissions: readonly string[]
): boolean {
  return (
    permissions.includes("modify") ||
    permissions.includes("sensitive")
  );
}

async function readJsonBody(
  request: Request
): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.text();

    if (
      new TextEncoder().encode(body).byteLength >
      MAX_REQUEST_BYTES
    ) {
      return null;
    }

    const parsed: unknown = JSON.parse(body);

    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      return null;
    }

    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function handleActionApprovalRequest(
  request: Request,
  env: ActionApprovalEnvironment
): Promise<Response | null> {
  const url = new URL(request.url);
  const isCreatePath = url.pathname === BASE_PATH;
  const decisionMatch = url.pathname.match(
    /^\/api\/v1\/action-approvals\/([^/]+)\/decision$/
  );

  if (!isCreatePath && !decisionMatch) {
    return null;
  }

  if (request.method !== "POST") {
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

  if (!hasActionPermission(context.permissions)) {
    return jsonError(
      "FORBIDDEN",
      "Une permission modify ou sensitive est nécessaire.",
      403
    );
  }

  const input = await readJsonBody(request);

  if (!input) {
    return jsonError(
      "INVALID_REQUEST",
      "Corps JSON invalide ou trop volumineux.",
      400
    );
  }

  if (isCreatePath) {
    if (
      typeof input.toolId !== "string" ||
      !TOOL_ID_PATTERN.test(input.toolId) ||
      !input.payload ||
      typeof input.payload !== "object" ||
      Array.isArray(input.payload)
    ) {
      return jsonError(
        "INVALID_APPROVAL",
        "Identifiant d'outil ou contenu d'action invalide.",
        400
      );
    }

    try {
      const approval = await createActionApproval(
        env.DB,
        {
          userId: identity.userId,
          toolId: input.toolId,
          payload: input.payload as {
            [key: string]: JsonValue;
          },
        }
      );

      return Response.json(
        {
          status: "success",
          approval,
        },
        { status: 201 }
      );
    } catch {
      return jsonError(
        "APPROVAL_UNAVAILABLE",
        "Impossible de créer la demande d'approbation.",
        503
      );
    }
  }

  if (
    typeof input.decision !== "string" ||
    (
      input.decision !== "approved" &&
      input.decision !== "rejected"
    )
  ) {
    return jsonError(
      "INVALID_DECISION",
      "La décision doit être approved ou rejected.",
      400
    );
  }

  try {
    const result = await decideActionApproval(
      env.DB,
      {
        approvalId: decisionMatch![1],
        userId: identity.userId,
        decision: input.decision,
      }
    );

    if (!result.success) {
      const status = result.reason === "expired" ? 410 : 409;

      return jsonError(
        result.reason === "expired"
          ? "APPROVAL_EXPIRED"
          : "APPROVAL_ALREADY_DECIDED",
        result.reason === "expired"
          ? "Cette demande a expiré."
          : "Cette demande est introuvable ou a déjà été traitée.",
        status
      );
    }

    return Response.json({
      status: "success",
      approval: result,
    });
  } catch {
    return jsonError(
      "APPROVAL_UNAVAILABLE",
      "Impossible de traiter cette décision.",
      503
    );
  }
}
