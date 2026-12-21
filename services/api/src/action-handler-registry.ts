
import type { PermissionLevel } from "../../../packages/contracts/src/index.js";
import type {
  JsonValue,
  ConsumedApprovalProof,
} from "./action-approvals.js";

export interface ActionExecutionContext {
  userId: string;
  permissions: readonly PermissionLevel[];
  retry?: boolean;
  approvalProof?: ConsumedApprovalProof;
}

export type ActionHandler = (
  payload: { [key: string]: JsonValue },
  context: ActionExecutionContext
) => Promise<void | JsonValue>;

export interface ActionHandlerRegistration {
  toolId: string;
  requiredPermissions: readonly PermissionLevel[];
  handler: ActionHandler;
}

interface RegisteredHandler {
  requiredPermissions: PermissionLevel[];
  handler: ActionHandler;
}

const TOOL_ID_PATTERN =
  /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;

const ALLOWED_PERMISSIONS: PermissionLevel[] = [
  "read",
  "prepare",
  "modify",
  "sensitive",
];

export class ActionHandlerRegistry {
  private readonly handlers = new Map<
    string,
    RegisteredHandler
  >();

  register(registration: ActionHandlerRegistration): void {
    if (
      !registration ||
      typeof registration.toolId !== "string" ||
      !TOOL_ID_PATTERN.test(registration.toolId)
    ) {
      throw new Error("Identifiant d'action invalide.");
    }

    if (this.handlers.has(registration.toolId)) {
      throw new Error("Ce gestionnaire est déjà enregistré.");
    }

    if (
      !Array.isArray(registration.requiredPermissions) ||
      registration.requiredPermissions.length === 0 ||
      !registration.requiredPermissions.every(
        (permission) =>
          ALLOWED_PERMISSIONS.includes(permission)
      ) ||
      new Set(registration.requiredPermissions).size !==
        registration.requiredPermissions.length
    ) {
      throw new Error("Permissions du gestionnaire invalides.");
    }

    if (typeof registration.handler !== "function") {
      throw new Error("Gestionnaire d'action invalide.");
    }

    this.handlers.set(registration.toolId, {
      requiredPermissions: [
        ...registration.requiredPermissions,
      ],
      handler: registration.handler,
    });
  }

  has(toolId: string): boolean {
    return this.handlers.has(toolId);
  }

  assertCanExecute(
    toolId: string,
    context: ActionExecutionContext
  ): void {
    const registered = this.handlers.get(toolId);

    if (!registered) {
      throw new Error("Action inconnue ou non autorisée.");
    }

    if (
      !context ||
      typeof context.userId !== "string" ||
      !context.userId.trim()
    ) {
      throw new Error("Contexte utilisateur invalide.");
    }

    if (
      !Array.isArray(context.permissions) ||
      !registered.requiredPermissions.every(
        (permission) =>
          context.permissions.includes(permission)
      )
    ) {
      throw new Error("Permission insuffisante.");
    }

    if (
      context.retry !== undefined &&
      typeof context.retry !== "boolean"
    ) {
      throw new Error("Indicateur de reprise invalide.");
    }
  }

  async execute(
    toolId: string,
    payload: { [key: string]: JsonValue },
    context: ActionExecutionContext
  ): Promise<void | JsonValue> {
    this.assertCanExecute(toolId, context);

    const registered = this.handlers.get(toolId)!;

    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload)
    ) {
      throw new Error("Contenu de l'action invalide.");
    }

    return registered.handler(payload, {
      userId: context.userId,
      permissions: [...context.permissions],
      retry: context.retry === true,
      approvalProof: context.approvalProof,
    });
  }

  get size(): number {
    return this.handlers.size;
  }
}
