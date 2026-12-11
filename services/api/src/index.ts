
import type { CoreRequest, RequestInput } from "../../../packages/contracts/src/index.js";
import { processRequest } from "../../../packages/core/src/index.js";
import { authenticateRequest } from "./auth.js";

const API_PREFIX = "/api/v1";

interface ApiEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
}

function errorResponse(
  code: string,
  message: string,
  status: number
): Response {
  return Response.json(
    { status: "error", code, message },
    { status }
  );
}

export default {
  async fetch(
    request: Request,
    env: ApiEnvironment
  ): Promise<Response> {
    const url = new URL(request.url);

    if (
      request.method === "GET" &&
      url.pathname === `${API_PREFIX}/health`
    ) {
      return Response.json({
        status: "success",
        service: "ANGUS API",
        version: "v1",
      });
    }

    if (
      request.method === "POST" &&
      url.pathname === `${API_PREFIX}/requests`
    ) {
      const identity = await authenticateRequest(request, env);

      if (!identity) {
        return errorResponse(
          "UNAUTHORIZED",
          "Authentification requise.",
          401
        );
      }

      let input: RequestInput;

      try {
        input = await request.json() as RequestInput;
      } catch {
        return errorResponse(
          "INVALID_REQUEST",
          "Corps de requête invalide.",
          400
        );
      }

      if (
        typeof input.message !== "string" ||
        !input.message.trim() ||
        (
          input.conversationId !== undefined &&
          typeof input.conversationId !== "string"
        )
      ) {
        return errorResponse(
          "INVALID_REQUEST",
          "Message ou conversation invalide.",
          400
        );
      }

      const coreRequest: CoreRequest = {
        requestId: crypto.randomUUID(),
        context: {
          identity,
          permissions: [],
        },
        message: input.message.trim(),
        ...(input.conversationId
          ? { conversationId: input.conversationId }
          : {}),
        createdAt: new Date().toISOString(),
      };

      const result = processRequest(coreRequest);

      return Response.json(result);
    }

    return errorResponse(
      "NOT_FOUND",
      "Route introuvable.",
      404
    );
  },
};
