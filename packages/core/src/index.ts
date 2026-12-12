
import type {
  CoreRequest,
  CoreResponse,
} from "../../contracts/src/index.js";

import { isAuthenticatedContext } from "../../security/src/index.js";
import { getAvailableSkills } from "./skills.js";

export function processRequest(
  request: CoreRequest
): CoreResponse {
  const requestId = request?.requestId || "unknown";

  if (
    !request ||
    !request.requestId ||
    !isAuthenticatedContext(request.context) ||
    !request.message?.trim()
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

  const availableSkills = getAvailableSkills(
    request.context.permissions
  );

  return {
    requestId,
    status: "success",
    message:
      "Le CORE ANGUS a bien reçu et validé la demande.",
    metadata: {
      stage: "core-foundation",
      processed: true,
      userId: request.context.identity.userId,
      skills: availableSkills.map((skill) => ({
        id: skill.id,
        name: skill.name,
        description: skill.description,
        instructions: skill.instructions,
      })),
    },
  };
}
