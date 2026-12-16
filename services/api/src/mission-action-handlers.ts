
import type { JsonValue } from "./action-approvals.js";
import type { ActionHandlerRegistry } from "./action-handler-registry.js";
import {
  getCoreToolRegistry,
} from "../../../packages/core/src/skills.js";
import {
  transitionMission,
  type MissionTransitionDatabase,
} from "./mission-transitions.js";
import type { MissionStatus } from "../../../packages/contracts/src/index.js";

const ACTIONS: Array<{
  toolId: string;
  transition: "pause" | "resume" | "cancel";
  expectedStatuses: MissionStatus[];
}> = [
  {
    toolId: "mission.pause",
    transition: "pause",
    expectedStatuses: ["planned", "running"],
  },
  {
    toolId: "mission.resume",
    transition: "resume",
    expectedStatuses: ["paused"],
  },
  {
    toolId: "mission.cancel",
    transition: "cancel",
    expectedStatuses: [
      "planned",
      "paused",
      "awaiting_approval",
      "failed",
    ],
  },
];

function readMissionId(
  payload: { [key: string]: JsonValue }
): string {
  const value = payload.missionId;

  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 128
  ) {
    throw new Error("Identifiant de mission invalide.");
  }

  return value;
}

export function registerMissionActionHandlers(
  registry: ActionHandlerRegistry,
  database: MissionTransitionDatabase
): void {
  for (const action of ACTIONS) {
    const tool = getCoreToolRegistry().get(action.toolId);

    if (!tool) {
      throw new Error(
        `Outil absent du catalogue CORE : ${action.toolId}.`
      );
    }

    registry.register({
      toolId: action.toolId,
      requiredPermissions: tool.requiredPermissions,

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
