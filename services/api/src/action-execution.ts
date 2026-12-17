
import type { PermissionLevel } from "../../../packages/contracts/src/index.js";
import {
  loadAndConsumeApprovedAction,
  type ApprovalDatabase,
  type JsonValue,
} from "./action-approvals.js";
import {
  ActionHandlerRegistry,
  type ActionExecutionContext,
} from "./action-handler-registry.js";
import { getCoreToolRegistry } from "../../../packages/core/src/skills.js";
import { validateToolInput } from "../../../packages/tools/src/manifest.js";

export interface ExecuteApprovedActionInput {
  approvalId: string;
  userId: string;
  permissions: readonly PermissionLevel[];
}

export type ExecuteApprovedActionResult =
  | {
      success: true;
      status: "executed";
      result: void | JsonValue;
    }
  | {
      success: false;
      reason: "not_available" | "expired";
    };

interface MissionStepStatusRow {
  mission_data: string;
}

function validateApprovedToolInput(
  toolId: string,
  payload: { [key: string]: JsonValue }
): void {
  const tool = getCoreToolRegistry().get(toolId);

  // Les actions internes sont validées par leur gestionnaire serveur.
  // Les outils du catalogue conservent leur validation stricte.
  if (!tool) {
    return;
  }

  const validation = validateToolInput(tool, payload);

  if (!validation.valid) {
    throw new Error(
      `Paramètres de l'action invalides : ${validation.errors.join(" ")}`
    );
  }
}

async function isMissionStepRetryable(
  database: ApprovalDatabase,
  userId: string,
  payload: { [key: string]: JsonValue }
): Promise<boolean> {
  const missionId = payload.missionId;
  const stepId = payload.stepId;

  if (
    typeof missionId !== "string" ||
    !missionId.trim() ||
    typeof stepId !== "string" ||
    !stepId.trim()
  ) {
    return false;
  }

  const statement = database
    .prepare(
      `SELECT mission_data
       FROM missions
       WHERE id = ?
         AND user_id = ?
       LIMIT 1`
    )
    .bind(missionId, userId) as ReturnType<
      ApprovalDatabase["prepare"]
    > & {
      first<T>(): Promise<T | null>;
    };

  const row = await statement.first<MissionStepStatusRow>();

  if (!row || typeof row.mission_data !== "string") {
    return false;
  }

  try {
    const mission: unknown = JSON.parse(row.mission_data);

    if (
      !mission ||
      typeof mission !== "object" ||
      !("userId" in mission) ||
      !("steps" in mission) ||
      !("status" in mission) ||
      mission.userId !== userId ||
      !Array.isArray(mission.steps)
    ) {
      return false;
    }

    const step = mission.steps.find(
      (item: unknown) =>
        item &&
        typeof item === "object" &&
        "id" in item &&
        item.id === stepId
    );

    if (
      !step ||
      typeof step !== "object" ||
      !("status" in step)
    ) {
      return false;
    }

    if (step.status === "failed") {
      return true;
    }

    return (
      step.status === "ready" &&
      (
        mission.status === "planned" ||
        mission.status === "running"
      )
    );
  } catch {
    return false;
  }
}

export async function executeApprovedAction(
  database: ApprovalDatabase,
  registry: ActionHandlerRegistry,
  input: ExecuteApprovedActionInput
): Promise<ExecuteApprovedActionResult> {
  if (
    !input ||
    typeof input.approvalId !== "string" ||
    !input.approvalId.trim() ||
    typeof input.userId !== "string" ||
    !input.userId.trim() ||
    !Array.isArray(input.permissions)
  ) {
    throw new Error("Contexte d'exécution invalide.");
  }

  const context: ActionExecutionContext = {
    userId: input.userId,
    permissions: input.permissions,
    retry: false,
  };

  const approvedAction = await loadAndConsumeApprovedAction(
    database,
    {
      approvalId: input.approvalId,
      userId: input.userId,

      beforeConsume: (toolId, payload) => {
        validateApprovedToolInput(toolId, payload);
        registry.assertCanExecute(toolId, context);
      },

      beforeRetry: async (toolId, payload) => {
        if (toolId !== "mission.step.execute-ai") {
          return false;
        }

        validateApprovedToolInput(toolId, payload);
        registry.assertCanExecute(toolId, context);

        return isMissionStepRetryable(
          database,
          input.userId,
          payload
        );
      },
    }
  );

  if (!approvedAction.success) {
    return approvedAction;
  }

  const executionContext: ActionExecutionContext = {
    ...context,
    retry: approvedAction.retry,
  };

  const result = await registry.execute(
    approvedAction.toolId,
    approvedAction.payload,
    executionContext
  );

  return {
    success: true,
    status: "executed",
    result,
  };
}
