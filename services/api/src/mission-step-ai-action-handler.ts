
import type { JsonValue } from "./action-approvals.js";
import type { ActionHandlerRegistry } from "./action-handler-registry.js";
import {
  getCoreToolRegistry,
} from "../../../packages/core/src/skills.js";
import {
  executeMissionStepWithAI,
  type MissionStepAIExecutionDatabase,
} from "./mission-step-ai-executor.js";
import type { AIProvider } from "./providers/types.js";

const ACTIONS = [
  {
    toolId: "mission.step.execute-ai",
    retry: false,
  },
  {
    toolId: "mission.step.retry-ai",
    retry: true,
  },
] as const;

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

export function registerMissionStepAIActionHandler(
  registry: ActionHandlerRegistry,
  database: MissionStepAIExecutionDatabase,
  provider: AIProvider,
  fallbackProvider: AIProvider | null = null
): void {
  const toolRegistry = getCoreToolRegistry();

  for (const action of ACTIONS) {
    const tool = toolRegistry.get(action.toolId);

    if (!tool) {
      throw new Error(
        `Outil absent du catalogue CORE : ${action.toolId}.`
      );
    }

    registry.register({
      toolId: action.toolId,
      requiredPermissions: tool.requiredPermissions,

      handler: async (payload, context): Promise<JsonValue> => {
        const missionId = readIdentifier(payload, "missionId");
        const stepId = readIdentifier(payload, "stepId");

        /*
         * Ce gestionnaire est appelé par le circuit d'exécution
         * après validation et consommation de l'approbation serveur.
         * Ne jamais construire cette valeur depuis le payload client.
         */
        const result = await executeMissionStepWithAI(
          database,
          {
            missionId,
            stepId,
            userId: context.userId,
            permissions: context.permissions,
            retry: action.retry || context.retry === true,
            approvalConsumed: true,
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
}
