
import type { PermissionLevel } from "../../../packages/contracts/src/index.js";
import {
  loadAndConsumeApprovedAction,
  type ApprovalDatabase,
} from "./action-approvals.js";
import {
  ActionHandlerRegistry,
} from "./action-handler-registry.js";

export interface ExecuteApprovedActionInput {
  approvalId: string;
  userId: string;
  permissions: readonly PermissionLevel[];
}

export type ExecuteApprovedActionResult =
  | {
      success: true;
      status: "executed";
      result: void | import("./action-approvals.js").JsonValue;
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

  // L'action et son contenu viennent exclusivement de D1.
  // L'approbation est consommée avant tout lancement.
  const approvedAction = await loadAndConsumeApprovedAction(
    database,
    {
      approvalId: input.approvalId,
      userId: input.userId,
    }
  );

  if (!approvedAction.success) {
    return approvedAction;
  }

  // Le registre n'accepte que les gestionnaires déclarés
  // côté serveur et vérifie leurs permissions.
  const result = await registry.execute(
    approvedAction.toolId,
    approvedAction.payload,
    {
      userId: input.userId,
      permissions: input.permissions,
    }
  );

  return {
    success: true,
    status: "executed",
    result,
  };
}
