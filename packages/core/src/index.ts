
import type {
  CoreRequest,
  CoreResponse,
} from "../../contracts/src/index.js";

export function processRequest(
  request: CoreRequest
): CoreResponse {
  const requestId = request?.requestId || "unknown";

  if (
    !request ||
    !request.requestId ||
    !request.context?.identity?.userId ||
    !request.context.identity.issuer ||
    !request.message?.trim() ||
    !Array.isArray(request.context.permissions)
  ) {
    return {
      requestId,
      status: "error",
      message: "La demande est invalide.",
      metadata: {
        code: "INVALID_REQUEST",
      },
    };
  }

  return {
    requestId,
    status: "success",
    message:
      "Le CORE ANGUS a bien reçu et validé la demande.",
    metadata: {
      stage: "core-foundation",
      processed: true,
      userId: request.context.identity.userId,
    },
  };
}
