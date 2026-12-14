
import type { JsonValue } from "./action-approvals.js";
import type { ActionHandlerRegistry } from "./action-handler-registry.js";
import {
  executeMissionStepWithAI,
  type MissionStepAIExecutionDatabase,
} from "./mission-step-ai-executor.js";
import type { AIProvider } from "./providers/types.js";

const TOOL_ID = "mission.step.execute-ai";

function readIdentifier(
  payload: { [key: string]: JsonValue },
  field: string
): string {
  const value = payload[field];

  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 128
  ) {
    throw new Error(`Identifiant ${field} invalide.`);
  }

  return value;
}

/**
 * Enregistre l'exécution IA d'une étape comme action approuvable.
 *
 * L'approbation modify est obligatoire.
 * Les permissions propres à l'étape et à ses compétences
 * restent vérifiées par le moteur d'exécution.
 */
export function registerMissionStepAIActionHandler(
  registry: ActionHandlerRegistry,
  database: MissionStepAIExecutionDatabase,
  provider: AIProvider,
  fallbackProvider: AIProvider | null = null
): void {
  registry.register({
    toolId: TOOL_ID,
    requiredPermissions: ["modify"],

    handler: async (payload, context): Promise<JsonValue> => {
      const missionId = readIdentifier(payload, "missionId");
      const stepId = readIdentifier(payload, "stepId");

      const result = await executeMissionStepWithAI(
        database,
        {
          missionId,
          stepId,
          userId: context.userId,
          permissions: context.permissions,
        },
        provider,
        fallbackProvider
      );

      if (result.status === "completed") {
        return {
          status: result.status,
          missionId: result.missionId,
          stepId: result.stepId,
          result: {
            content: result.result.content,
            provider: result.result.provider,
            model: result.result.model,
          },
        };
      }

      if (result.status === "failed") {
        return {
          status: result.status,
          missionId: result.missionId,
          stepId: result.stepId,
          error: result.error,
        };
      }

      if (result.status === "not_ready") {
        return {
          status: result.status,
          reason: result.reason,
        };
      }

      return {
        status: "not_found",
      };
    },
  });
}
