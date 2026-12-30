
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

/**
 * Image reçue depuis l'interface utilisateur.
 * Les données sont encodées en Base64.
 */
export interface RequestImageInput {
  mimeType: string;
  data: string;
  name?: string;
}

export type RequestWorkMode = "assistant" | "flash" | "research";

export interface RequestInput {
  message: string;
  workMode?: RequestWorkMode;
  conversationId?: string;
  images?: RequestImageInput[];
}

export interface CoreRequest {
  requestId: string;
  context: AuthenticatedContext;
  message: string;
  conversationId?: string;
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

/**
 * Identité vérifiée par l'API après authentification.
 * Ne peut pas être construite à partir des données du navigateur.
 */
export interface AuthenticatedIdentity {
  userId: string;
  issuer: string;
  authenticatedAt: string;
}

/**
 * Contexte de sécurité construit exclusivement par l'API.
 */
export interface AuthenticatedContext {
  identity: AuthenticatedIdentity;
  permissions: PermissionLevel[];
}

/**
 * Projet central appartenant à un utilisateur authentifié.
 */
export type ProjectStatus = "active" | "paused" | "completed" | "archived";

export interface Project {
  id: string;
  userId: string;
  name: string;
  description: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
}

/**
 * États possibles d'une mission.
 */
export type MissionStatus =
  | "draft"
  | "planned"
  | "awaiting_approval"
  | "awaiting_input"
  | "running"
  | "paused"
  | "completed"
  | "failed"
  | "cancelled";

/**
 * États possibles d'une étape de mission.
 */
export type MissionStepStatus =
  | "pending"
  | "ready"
  | "awaiting_approval"
  | "needs_input"
  | "running"
  | "completed"
  | "failed"
  | "skipped"
  | "cancelled";

/**
 * Étape individuelle d'une mission.
 */
/** Copie de travail non validée. Ne constitue jamais un résultat d'étape. */
export interface MissionVerificationCheckpoint {
  version: 1;
  contextHash: string;
  savedAtMs: number;
  content: string;
  provider: string;
  model: string;
  sources: Array<{ title: string; url: string; content: string; score: number | null; publishedDate: string | null }>;
}

export interface MissionStep {
  id: string;
  missionId: string;
  title: string;
  description: string;
  status: MissionStepStatus;
  skillIds: string[];
  toolIds: string[];
  requiredPermissions: PermissionLevel[];
  dependsOn: string[];
  result?: unknown;
  error?: string;
  questions?: string[];
  inputAnswers?: Record<string, string>;
  verificationCheckpoint?: MissionVerificationCheckpoint;
  retryNotBeforeMs?: number;
}

/**
 * Mission appartenant à un utilisateur authentifié.
 */
export interface Mission {
  id: string;
  userId: string;
  projectId?: string;
  title: string;
  objective: string;
  status: MissionStatus;
  steps: MissionStep[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  result?: unknown;
  error?: string;
}
