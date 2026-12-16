
import type { JsonValue } from "./action-approvals.js";
import type { ActionHandlerRegistry } from "./action-handler-registry.js";
import {
  transitionMissionStep,
  type MissionStepDatabase,
  type MissionStepTransition,
} from "./mission-step-store.js";

const ACTIONS: Array<{
  toolId: string;
  transition: MissionStepTransition;
}> = [
  {
    toolId: "mission.step.start",
    transition: "start",
  },
  {
    toolId: "mission.step.retry",
    transition: "retry",
  },
  {
    toolId: "mission.step.complete",
    transition: "complete",
  },
  {
    toolId: "mission.step.fail",
    transition: "fail",
  },
];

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
 * Enregistre les actions de transition des étapes.
 * Toutes exigent modify et passent par l'approbation.
 */
export function registerMissionStepActionHandlers(
  registry: ActionHandlerRegistry,
  database: MissionStepDatabase
): void {
  for (const action of ACTIONS) {
    registry.register({
      toolId: action.toolId,
      requiredPermissions: ["modify"],

      handler: async (payload, context): Promise<JsonValue> => {
        const missionId = readIdentifier(payload, "missionId");
        const stepId = readIdentifier(payload, "stepId");

        let error: string | undefined;

        if (action.transition === "fail") {
          if (
            typeof payload.error !== "string" ||
            !payload.error.trim() ||
            payload.error.length > 4000
          ) {
            throw new Error("Motif d'échec invalide.");
          }

          error = payload.error;
        }

        const result = await transitionMissionStep(
          database,
          {
            missionId,
            stepId,
            userId: context.userId,
            transition: action.transition,
            ...(action.transition === "complete" &&
            payload.result !== undefined
              ? { result: payload.result }
              : {}),
            ...(error !== undefined ? { error } : {}),
          }
        );

        return {
          status: result.status,
          missionId,
          stepId,
          stepStatus: result.stepStatus ?? null,
        };
      },
    });
  }
}
