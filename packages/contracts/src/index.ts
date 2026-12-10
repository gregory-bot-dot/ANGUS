
export type PermissionLevel =
  | "read"
  | "prepare"
  | "modify"
  | "sensitive";

export type CoreStatus = "success" | "error";

export type AngusErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "INVALID_REQUEST"
  | "CORE_ERROR"
  | "INTERNAL_ERROR";

export interface RequestInput {
  message: string;
  conversationId?: string;
}

export interface CoreRequest {
  requestId: string;
  userId: string;
  message: string;
  conversationId?: string;
  permissions: PermissionLevel[];
  createdAt: string;
}

export interface CoreResponse {
  requestId: string;
  status: CoreStatus;
  message: string;
  metadata?: Record<string, unknown>;
}

export interface AngusError {
  code: AngusErrorCode;
  message: string;
  requestId?: string;
}
