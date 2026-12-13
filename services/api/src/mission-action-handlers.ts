
import type { JsonValue } from "./action-approvals.js";
import type { ActionHandlerRegistry } from "./action-handler-registry.js";
import type { MissionStatus } from "../../../packages/contracts/src/index.js";
import {
  transitionMission,
  type MissionTransition,
  type MissionTransitionDatabase,
} from "./mission-transitions.js";

const ACTIONS: Array<{
  toolId: string;
  transition: MissionTransition;
  expectedStatuses: MissionStatus[];
}> = [
  {
    toolId: "mission.pause",
    transition: "pause",
    expectedStatuses: ["planned"],
  },
  {
    toolId: "mission.resume",
    transition: "resume",
    expectedStatuses: ["paused"],
  },
  {
    toolId: "mission.cancel",
    transition: "cancel",
    expectedStatuses: ["planned", "paused"],
  },
];

function readMissionId(payload: {
  [key: string]: JsonValue;
}): string {
  const missionId = payload.missionId;

  if (
    typeof missionId !== "string" ||
    !missionId.trim() ||
    missionId.length > 128
  ) {
    throw new Error("Identifiant de mission invalide.");
  }

  return missionId;
}

/**
 * Enregistre les actions de cycle de vie.
 * Chaque action exige la permission modify
 * et passe par le système d'approbation existant.
 */
export function registerMissionActionHandlers(
  registry: ActionHandlerRegistry,
  database: MissionTransitionDatabase
): void {
  for (const action of ACTIONS) {
    registry.register({
      toolId: action.toolId,
      requiredPermissions: ["modify"],
      handler: async (
        payload,
        context
      ): Promise<JsonValue> => {
        const missionId = readMissionId(payload);
        const expectedStatus = payload.expectedStatus;

        if (
          typeof expectedStatus !== "string" ||
          !action.expectedStatuses.includes(
            expectedStatus as MissionStatus
          )
        ) {
          throw new Error("État attendu de mission invalide.");
        }

        const result = await transitionMission(
          database,
          {
            missionId,
            userId: context.userId,
            transition: action.transition,
            expectedStatus: expectedStatus as MissionStatus,
          }
        );

        if (result.status !== "updated") {
          return {
            status: "not_found_or_conflict",
            missionId,
          };
        }

        return {
          status: "updated",
          missionId,
          toStatus: result.toStatus ?? null,
        };
      },
    });
  }
}
