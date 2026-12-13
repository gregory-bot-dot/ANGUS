
import type { PermissionLevel } from "../../../packages/contracts/src/index.js";
import {
  loadAndConsumeApprovedAction,
  type ApprovalDatabase,
  type JsonValue,
} from "./action-approvals.js";
import { ActionHandlerRegistry } from "./action-handler-registry.js";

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

  const context = {
    userId: input.userId,
    permissions: input.permissions,
  };

  const approvedAction = await loadAndConsumeApprovedAction(
    database,
    {
      approvalId: input.approvalId,
      userId: input.userId,

      // Contrôle effectué avant la consommation dans D1.
      beforeConsume: (toolId) => {
        registry.assertCanExecute(toolId, context);
      },
    }
  );

  if (!approvedAction.success) {
    return approvedAction;
  }

  const result = await registry.execute(
    approvedAction.toolId,
    approvedAction.payload,
    context
  );

  return {
    success: true,
    status: "executed",
    result,
  };
}
