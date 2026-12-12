
import type { MemoryDatabase } from "./memory.js";
import {
  listMemories,
  saveMemory,
  archiveMemory,
  type MemoryCategory,
} from "./memory.js";
import type { PermissionsDatabase } from "./permissions.js";
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";

interface MemoryApiEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: MemoryDatabase & PermissionsDatabase;
}

const API_PREFIX = "/api/v1";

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

export async function handleMemoryRequest(
  request: Request,
  env: MemoryApiEnvironment
): Promise<Response | null> {
  const url = new URL(request.url);
  const basePath = `${API_PREFIX}/memory`;
  const isListOrSave = url.pathname === basePath;
  const archiveMatch = url.pathname.match(
    /^\/api\/v1\/memory\/([^/]+)$/
  );

  if (!isListOrSave && !archiveMatch) {
    return null;
  }

  const method = request.method;

  if (
    (isListOrSave && method !== "GET" && method !== "POST") ||
    (archiveMatch && method !== "DELETE")
  ) {
    return jsonError("METHOD_NOT_ALLOWED", "Méthode non autorisée.", 405);
  }

  const identity = await authenticateRequest(request, env);

  if (!identity) {
    return jsonError("UNAUTHORIZED", "Authentification requise.", 401);
  }

  let context;

  try {
    context = await buildAuthenticatedContext(identity, env.DB);
  } catch {
    return jsonError(
      "PERMISSIONS_UNAVAILABLE",
      "Impossible de vérifier les permissions.",
      503
    );
  }

  const requiredPermission = method === "GET" ? "read" : "modify";

  if (!context.permissions.includes(requiredPermission)) {
    return jsonError(
      "FORBIDDEN",
      "Permission insuffisante.",
      403
    );
  }

  try {
    if (method === "GET") {
      const memories = await listMemories(env.DB, identity.userId);
      return Response.json({ status: "success", memories });
    }

    if (method === "POST") {
      const input = await request.json() as Record<string, unknown>;

      if (
        input.approved !== true ||
        typeof input.category !== "string" ||
        typeof input.title !== "string" ||
        typeof input.content !== "string"
      ) {
        return jsonError(
          "INVALID_MEMORY",
          "Une validation explicite et un contenu valide sont requis.",
          400
        );
      }

      const memory = await saveMemory(
        env.DB,
        identity.userId,
        input.category as MemoryCategory,
        input.title,
        input.content,
        "user_confirmed"
      );

      return Response.json({
        status: "success",
        memory,
      }, { status: 201 });
    }

    const memoryId = decodeURIComponent(archiveMatch![1]);
    const result = await archiveMemory(
      env.DB,
      identity.userId,
      memoryId
    );

    if (result.status === "not_found") {
      return jsonError("NOT_FOUND", "Mémoire introuvable.", 404);
    }

    return Response.json({
  status: "success",
  memoryStatus: result.status,
});
  } catch {
    return jsonError(
      "MEMORY_UNAVAILABLE",
      "Impossible de traiter la mémoire.",
      503
    );
  }
}
