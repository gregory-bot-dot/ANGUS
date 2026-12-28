import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import {
  deleteProviderConnection,
  getProviderConnectionSecret,
  listProviderConnections,
  recordProviderConnectionTest,
  saveProviderConnection,
  updateProviderConnectionSettings,
  type ProviderConnectionDatabase,
} from "./provider-connection-store.js";
interface ProviderConnectionRouteEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase & ProviderConnectionDatabase;
  AI_PROVIDER_ENCRYPTION_KEY?: string;
}
const BASE_PATH = "/api/v1/provider-connections";
const CONNECTION_PATH =
  /^\/api\/v1\/provider-connections\/([^/]+)(\/test)?$/;
const MAX_BODY_BYTES = 16 * 1024;
interface ProviderTestResult {
  success: boolean;
  message: string;
  httpStatus?: number;
}
function jsonError(
  code: string,
  message: string,
  status: number,
): Response {
  return Response.json(
    { status: "error", code, message },
    { status },
  );
}
async function readJson(
  request: Request,
): Promise<Record<string, unknown> | null> {
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
      return null;
    }
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return null;
    }
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}
function parseConnectionId(raw: string): string | null {
  try {
    const id = decodeURIComponent(raw);
    return id.trim() && id.length <= 100 && !id.includes("/")
      ? id
      : null;
  } catch {
    return null;
  }
}
async function testProviderApiKey(
  providerId: string,
  apiKey: string,
): Promise<ProviderTestResult> {
  try {
    if (providerId === "tavily") {
      const response = await fetch(
        "https://api.tavily.com/search",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            query: "ANGUS test de connexion",
            search_depth: "basic",
            max_results: 1,
          }),
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!response.ok) {
        return {
          success: false,
          message:
            response.status === 401 || response.status === 403
              ? "Clé API Tavily refusée."
              : "Tavily a refusé la vérification.",
          httpStatus: response.status,
        };
      }
      return {
        success: true,
        message: "Connexion Tavily opérationnelle.",
        httpStatus: response.status,
      };
    }
    let endpoint: string;
    if (providerId === "groq") {
      endpoint = "https://api.groq.com/openai/v1/models";
    } else if (providerId === "openrouter") {
      endpoint = "https://openrouter.ai/api/v1/key";
    } else {
      return {
        success: false,
        message: "Ce fournisseur n'est pas encore pris en charge.",
      };
    }
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      return {
        success: false,
        message:
          response.status === 401 || response.status === 403
            ? "Clé API refusée par le fournisseur."
            : "Le fournisseur a refusé la vérification.",
        httpStatus: response.status,
      };
    }
    return {
      success: true,
      message: "Clé API acceptée par le fournisseur.",
      httpStatus: response.status,
    };
  } catch {
    return {
      success: false,
      message: "Le fournisseur n'a pas pu être contacté.",
    };
  }
}
export async function handleProviderConnectionRequest(
  request: Request,
  env: ProviderConnectionRouteEnvironment,
): Promise<Response | null> {
  const url = new URL(request.url);
  const isListPath = url.pathname === BASE_PATH;
  const connectionMatch = url.pathname.match(CONNECTION_PATH);
  const isTestPath = Boolean(connectionMatch?.[2]);
  if (!isListPath && !connectionMatch) {
    return null;
  }
  const method = request.method;
  if (
    (isListPath && method !== "GET" && method !== "POST") ||
    (connectionMatch && isTestPath && method !== "POST") ||
    (
      connectionMatch &&
      !isTestPath &&
      method !== "DELETE" &&
      method !== "PATCH"
    )
  ) {
    return jsonError(
      "METHOD_NOT_ALLOWED",
      "Méthode non autorisée.",
      405,
    );
  }
  const identity = await authenticateRequest(request, env);
  if (!identity) {
    return jsonError(
      "UNAUTHORIZED",
      "Authentification requise.",
      401,
    );
  }
  let context;
  try {
    context = await buildAuthenticatedContext(identity, env.DB);
  } catch {
    return jsonError(
      "PERMISSIONS_UNAVAILABLE",
      "Impossible de vérifier les permissions.",
      503,
    );
  }
  const requiredPermission = method === "GET" ? "read" : "modify";
  if (!context.permissions.includes(requiredPermission)) {
    return jsonError(
      "FORBIDDEN",
      `La permission ${requiredPermission} est nécessaire.`,
      403,
    );
  }
  try {
    if (method === "GET") {
      const connections = await listProviderConnections(
        env.DB,
        identity.userId,
      );
      return Response.json({
        status: "success",
        connections,
        metadata: {
          count: connections.length,
          limit: 100,
        },
      });
    }
    if (isListPath && method === "POST") {
      if (
        typeof env.AI_PROVIDER_ENCRYPTION_KEY !== "string" ||
        !env.AI_PROVIDER_ENCRYPTION_KEY.trim()
      ) {
        return jsonError(
          "PROVIDER_ENCRYPTION_UNAVAILABLE",
          "Le stockage sécurisé des clés API n'est pas encore configuré.",
          503,
        );
      }
      const input = await readJson(request);
      if (!input) {
        return jsonError(
          "INVALID_REQUEST",
          "Corps JSON invalide ou trop volumineux.",
          400,
        );
      }
      if (
        typeof input.providerId !== "string" ||
        !input.providerId.trim() ||
        input.providerId.trim().length > 100 ||
        typeof input.displayName !== "string" ||
        !input.displayName.trim() ||
        input.displayName.trim().length > 100 ||
        typeof input.apiKey !== "string" ||
        !input.apiKey.trim() ||
        input.apiKey.length > 4096
      ) {
        return jsonError(
          "INVALID_PROVIDER_CONNECTION",
          "Fournisseur, nom ou clé API invalide.",
          400,
        );
      }
      if (
        input.model !== undefined &&
        input.model !== null &&
        (typeof input.model !== "string" || input.model.length > 200)
      ) {
        return jsonError(
          "INVALID_PROVIDER_CONNECTION",
          "Modèle invalide.",
          400,
        );
      }
      if (
        input.priority !== undefined &&
        (
          typeof input.priority !== "number" ||
          !Number.isInteger(input.priority) ||
          input.priority < 0 ||
          input.priority > 10000
        )
      ) {
        return jsonError(
          "INVALID_PROVIDER_CONNECTION",
          "Priorité invalide.",
          400,
        );
      }
      const connection = await saveProviderConnection(
        env.DB,
        identity.userId,
        {
          providerId: input.providerId,
          displayName: input.displayName,
          model: input.model as string | null | undefined,
          apiKey: input.apiKey.trim(),
          priority: input.priority as number | undefined,
        },
        env.AI_PROVIDER_ENCRYPTION_KEY,
      );
      return Response.json(
        {
          status: "success",
          connection,
          message: "Connexion fournisseur enregistrée.",
        },
        { status: 201 },
      );
    }
    const connectionId = parseConnectionId(connectionMatch![1]);
    if (!connectionId) {
      return jsonError(
        "INVALID_CONNECTION_ID",
        "Identifiant de connexion invalide.",
        400,
      );
    }
    if (isTestPath) {
      if (
        typeof env.AI_PROVIDER_ENCRYPTION_KEY !== "string" ||
        !env.AI_PROVIDER_ENCRYPTION_KEY.trim()
      ) {
        return jsonError(
          "PROVIDER_ENCRYPTION_UNAVAILABLE",
          "Le stockage sécurisé des clés API n'est pas encore configuré.",
          503,
        );
      }
      const connections = await listProviderConnections(
        env.DB,
        identity.userId,
      );
      const connection = connections.find(
        (item) => item.id === connectionId,
      );
      if (!connection) {
        return jsonError(
          "NOT_FOUND",
          "Connexion fournisseur introuvable.",
          404,
        );
      }
      if (
        connection.providerId !== "groq" &&
        connection.providerId !== "openrouter" &&
        connection.providerId !== "tavily"
      ) {
        return jsonError(
          "UNSUPPORTED_PROVIDER",
          "Ce fournisseur n'est pas encore pris en charge pour les tests.",
          400,
        );
      }
      const apiKey = await getProviderConnectionSecret(
        env.DB,
        identity.userId,
        connectionId,
        env.AI_PROVIDER_ENCRYPTION_KEY,
      );
      if (!apiKey) {
        return jsonError(
          "PROVIDER_SECRET_NOT_FOUND",
          "La clé API de cette connexion est introuvable.",
          404,
        );
      }
      const testResult = await testProviderApiKey(
        connection.providerId,
        apiKey,
      );
      await recordProviderConnectionTest(
        env.DB,
        identity.userId,
        connectionId,
        testResult.success ? "success" : "failure",
      );
      return Response.json({
        status: "success",
        test: {
          success: testResult.success,
          providerId: connection.providerId,
          displayName: connection.displayName,
          model: connection.model,
          message: testResult.message,
          httpStatus: testResult.httpStatus ?? null,
          testedAt: new Date().toISOString(),
        },
      });
    }
    if (method === "PATCH") {
      const input = await readJson(request);
      if (!input) {
        return jsonError(
          "INVALID_REQUEST",
          "Corps JSON invalide ou trop volumineux.",
          400,
        );
      }
      if (
        (input.status !== "active" && input.status !== "disabled") ||
        typeof input.priority !== "number" ||
        !Number.isInteger(input.priority) ||
        input.priority < 0 ||
        input.priority > 10000 ||
        typeof input.isPrimary !== "boolean"
      ) {
        return jsonError(
          "INVALID_PROVIDER_SETTINGS",
          "Paramètres fournisseur invalides.",
          400,
        );
      }
      const updated = await updateProviderConnectionSettings(
        env.DB,
        identity.userId,
        connectionId,
        {
          status: input.status,
          priority: input.priority,
          isPrimary: input.isPrimary,
        },
      );
      if (!updated) {
        return jsonError(
          "NOT_FOUND",
          "Connexion fournisseur introuvable.",
          404,
        );
      }
      return Response.json({
        status: "success",
        message: "Paramètres fournisseur mis à jour.",
      });
    }
    const deleted = await deleteProviderConnection(
      env.DB,
      identity.userId,
      connectionId,
    );
    if (!deleted) {
      return jsonError(
        "NOT_FOUND",
        "Connexion fournisseur introuvable.",
        404,
      );
    }
    return Response.json({
      status: "success",
      message: "Connexion fournisseur supprimée.",
    });
  } catch {
    return jsonError(
      "PROVIDER_CONNECTION_UNAVAILABLE",
      "Impossible de traiter les connexions fournisseurs pour le moment.",
      503,
    );
  }
}