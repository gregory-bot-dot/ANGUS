
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  run(): Promise<{ meta?: { changes?: number } }>;
  first?<T>(): Promise<T | null>;
}

export interface ApprovalDatabase {
  prepare(query: string): D1Statement;
  batch?(
    statements: D1Statement[]
  ): Promise<Array<{ meta?: { changes?: number } }>>;
}

export interface CreateApprovalInput {
  userId: string;
  toolId: string;
  payload: { [key: string]: JsonValue };
}

export interface ApprovalRequest {
  approvalId: string;
  status: "pending";
  expiresAt: string;
}

export type ApprovalDecision = "approved" | "rejected";

export type ApprovalDecisionResult =
  | { success: true; status: ApprovalDecision }
  | {
      success: false;
      reason: "not_found" | "expired" | "already_decided";
    };

export interface ConsumeApprovalInput {
  approvalId: string;
  userId: string;
  toolId: string;
  payload: { [key: string]: JsonValue };
}

export type ConsumeApprovalResult =
  | { success: true; status: "consumed" }
  | {
      success: false;
      reason: "expired" | "not_available";
    };

const APPROVAL_DURATION_MS = 5 * 60 * 1000;
const MAX_PAYLOAD_BYTES = 32 * 1024;
const TOOL_ID_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
const RETRYABLE_AI_TOOL = "mission.step.execute-ai";
const RETRY_AI_TOOL = "mission.step.retry-ai";
const consumedApprovalProofs = new WeakSet<object>();

declare const consumedApprovalBrand: unique symbol;

export interface ConsumedApprovalProof {
  readonly [consumedApprovalBrand]: true;
}

function createConsumedApprovalProof(): ConsumedApprovalProof {
  const proof = Object.freeze({});
  consumedApprovalProofs.add(proof);
  return proof as ConsumedApprovalProof;
}

export function isConsumedApprovalProof(
  value: unknown
): value is ConsumedApprovalProof {
  return (
    typeof value === "object" &&
    value !== null &&
    consumedApprovalProofs.has(value)
  );
}
function canonicalize(value: JsonValue): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(",")}]`;
  }

  const keys = Object.keys(value).sort();

  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`)
    .join(",")}}`;
}

async function hashPayload(payload: JsonValue): Promise<string> {
  const canonical = canonicalize(payload);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function validatePayload(
  payload: unknown
): asserts payload is { [key: string]: JsonValue } {
  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    throw new Error("Le contenu de l'action doit être un objet JSON.");
  }

  const canonicalPayload = canonicalize(
    payload as { [key: string]: JsonValue }
  );

  const payloadBytes = new TextEncoder().encode(canonicalPayload);

  if (payloadBytes.byteLength > MAX_PAYLOAD_BYTES) {
    throw new Error("Le contenu de l'action est trop volumineux.");
  }
}

export async function createActionApproval(
  database: ApprovalDatabase,
  input: CreateApprovalInput,
  now = new Date()
): Promise<ApprovalRequest> {
  if (!input.userId.trim()) {
    throw new Error("Identifiant utilisateur invalide.");
  }

  if (!TOOL_ID_PATTERN.test(input.toolId)) {
    throw new Error("Identifiant d'outil invalide.");
  }

  validatePayload(input.payload);

  const canonicalPayload = canonicalize(input.payload);
  const payloadHash = await hashPayload(input.payload);
  const approvalId = crypto.randomUUID();
  const createdAt = now.toISOString();
  const expiresAt = new Date(
    now.getTime() + APPROVAL_DURATION_MS
  ).toISOString();

  await database
    .prepare(
      `INSERT INTO action_approvals (
        approval_id,
        user_id,
        tool_id,
        action_payload,
        payload_hash,
        status,
        created_at,
        expires_at
      ) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`
    )
    .bind(
      approvalId,
      input.userId,
      input.toolId,
      canonicalPayload,
      payloadHash,
      createdAt,
      expiresAt
    )
    .run();

  return {
    approvalId,
    status: "pending",
    expiresAt,
  };
}

export async function decideActionApproval(
  database: ApprovalDatabase,
  input: {
    approvalId: string;
    userId: string;
    decision: ApprovalDecision;
  },
  now = new Date()
): Promise<ApprovalDecisionResult> {
  if (!input.approvalId.trim() || !input.userId.trim()) {
    return { success: false, reason: "not_found" };
  }

  if (
    input.decision !== "approved" &&
    input.decision !== "rejected"
  ) {
    return { success: false, reason: "not_found" };
  }

  const timestamp = now.toISOString();

  const approvalStatement = database
    .prepare(
      `SELECT tool_id, action_payload, status, expires_at
       FROM action_approvals
       WHERE approval_id = ?
         AND user_id = ?
       LIMIT 1`
    )
    .bind(input.approvalId, input.userId) as D1Statement & {
      first<T>(): Promise<T | null>;
    };

  const approval = await approvalStatement.first<{
    tool_id: unknown;
    action_payload: unknown;
    status: unknown;
    expires_at: unknown;
  }>();

  if (!approval) {
    return { success: false, reason: "not_found" };
  }

  if (approval.status !== "pending") {
    return { success: false, reason: "already_decided" };
  }

  if (
    typeof approval.expires_at !== "string" ||
    approval.expires_at <= timestamp
  ) {
    await database
      .prepare(
        `UPDATE action_approvals
         SET status = 'expired'
         WHERE approval_id = ?
           AND user_id = ?
           AND status = 'pending'
           AND expires_at <= ?`
      )
      .bind(input.approvalId, input.userId, timestamp)
      .run();

    return { success: false, reason: "expired" };
  }

  if (input.decision === "rejected") {
    const rejected = await database
      .prepare(
        `UPDATE action_approvals
         SET status = 'rejected',
             approved_at = NULL
         WHERE approval_id = ?
           AND user_id = ?
           AND status = 'pending'
           AND expires_at > ?`
      )
      .bind(input.approvalId, input.userId, timestamp)
      .run();

    if ((rejected.meta?.changes ?? 0) !== 1) {
      return { success: false, reason: "already_decided" };
    }

    return { success: true, status: "rejected" };
  }
  if (approval.tool_id === RETRY_AI_TOOL) {
    if (typeof approval.action_payload !== "string") {
      return { success: false, reason: "already_decided" };
    }

    let payload: unknown;

    try {
      payload = JSON.parse(approval.action_payload);
    } catch {
      return { success: false, reason: "already_decided" };
    }

    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return { success: false, reason: "already_decided" };
    }

    const missionId = (payload as Record<string, unknown>).missionId;
    const stepId = (payload as Record<string, unknown>).stepId;

    if (typeof missionId !== "string" || typeof stepId !== "string") {
      return { success: false, reason: "already_decided" };
    }

    const missionStatement = database
      .prepare(
        `SELECT mission_data
         FROM missions
         WHERE id = ? AND user_id = ?
         LIMIT 1`
      )
      .bind(missionId, input.userId) as D1Statement & {
        first<T>(): Promise<T | null>;
      };

    const missionRow = await missionStatement.first<{
      mission_data: unknown;
    }>();

    if (typeof missionRow?.mission_data !== "string") {
      return { success: false, reason: "already_decided" };
    }

    let mission: any;

    try {
      mission = JSON.parse(missionRow.mission_data);
    } catch {
      return { success: false, reason: "already_decided" };
    }

    if (
      !mission ||
      mission.id !== missionId ||
      mission.userId !== input.userId ||
      mission.status !== "failed" ||
      !Array.isArray(mission.steps)
    ) {
      return { success: false, reason: "already_decided" };
    }

    const matchingSteps = mission.steps.filter(
      (step: any) => step?.id === stepId
    );

    if (
      matchingSteps.length !== 1 ||
      matchingSteps[0].missionId !== missionId ||
      matchingSteps[0].status !== "failed" ||
      !Array.isArray(matchingSteps[0].dependsOn)
    ) {
      return { success: false, reason: "already_decided" };
    }

    if (!database.batch) {
      throw new Error(
        "La base de données ne prend pas en charge les transactions batch."
      );
    }

    const statements = [
      database
        .prepare(
          `UPDATE action_approvals
           SET status = 'approved',
               approved_at = ?
           WHERE approval_id = ?
             AND user_id = ?
             AND tool_id = ?
             AND status = 'pending'
             AND expires_at > ?
             AND EXISTS (
               SELECT 1
               FROM missions
               WHERE id = ?
                 AND user_id = ?
                 AND mission_data = ?
             )`
        )
        .bind(
          timestamp,
          input.approvalId,
          input.userId,
          RETRY_AI_TOOL,
          timestamp,
          missionId,
          input.userId,
          missionRow.mission_data
        ),

      database
        .prepare(
          `INSERT INTO mission_step_events (
             id, mission_id, step_id, user_id, actor_user_id,
             event_type, from_status, to_status, created_at
           )
           SELECT NULL, NULL, NULL, NULL, NULL,
                  NULL, NULL, NULL, NULL
           WHERE changes() = 0`
        ),

      database
        .prepare(
          `INSERT INTO mission_step_events (
             id, mission_id, step_id, user_id, actor_user_id,
             event_type, from_status, to_status, created_at
           )
           SELECT ?, ?, ?, ?, ?, 'approved', 'failed', 'failed', ?
           WHERE EXISTS (
             SELECT 1
             FROM action_approvals
             WHERE approval_id = ?
               AND user_id = ?
               AND tool_id = ?
               AND status = 'approved'
           )
           AND EXISTS (
             SELECT 1
             FROM missions
             WHERE id = ?
               AND user_id = ?
               AND mission_data = ?
           )`
        )
        .bind(
          crypto.randomUUID(),
          missionId,
          stepId,
          input.userId,
          input.userId,
          timestamp,
          input.approvalId,
          input.userId,
          RETRY_AI_TOOL,
          missionId,
          input.userId,
          missionRow.mission_data
        ),

      database
        .prepare(
          `INSERT INTO mission_step_events (
             id, mission_id, step_id, user_id, actor_user_id,
             event_type, from_status, to_status, created_at
           )
           SELECT NULL, NULL, NULL, NULL, NULL,
                  NULL, NULL, NULL, NULL
           WHERE changes() = 0`
        ),
    ];

    await database.batch(statements);

    return {
      success: true,
      status: "approved",
    };
  }
  if (approval.tool_id === RETRYABLE_AI_TOOL) {
    if (typeof approval.action_payload !== "string") {
      return { success: false, reason: "already_decided" };
    }

    let payload: unknown;

    try {
      payload = JSON.parse(approval.action_payload);
    } catch {
      return { success: false, reason: "already_decided" };
    }

    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload)
    ) {
      return { success: false, reason: "already_decided" };
    }

    const missionId = (payload as Record<string, unknown>).missionId;
    const stepId = (payload as Record<string, unknown>).stepId;

    if (
      typeof missionId !== "string" ||
      typeof stepId !== "string"
    ) {
      return { success: false, reason: "already_decided" };
    }

    const missionStatement = database
      .prepare(
        `SELECT mission_data
         FROM missions
         WHERE id = ?
           AND user_id = ?
         LIMIT 1`
      )
      .bind(missionId, input.userId) as D1Statement & {
        first<T>(): Promise<T | null>;
      };

    const missionRow = await missionStatement.first<{
      mission_data: unknown;
    }>();

    if (typeof missionRow?.mission_data !== "string") {
      return { success: false, reason: "already_decided" };
    }

    let mission: any;

    try {
      mission = JSON.parse(missionRow.mission_data);
    } catch {
      return { success: false, reason: "already_decided" };
    }

    if (
      !mission ||
      mission.userId !== input.userId ||
      !Array.isArray(mission.steps)
    ) {
      return { success: false, reason: "already_decided" };
    }

    const matchingSteps = mission.steps.filter(
      (step: any) => step?.id === stepId
    );

    if (
      matchingSteps.length !== 1 ||
      matchingSteps[0].missionId !== missionId ||
      matchingSteps[0].status !== "awaiting_approval" ||
      !Array.isArray(matchingSteps[0].dependsOn)
    ) {
      return { success: false, reason: "already_decided" };
    }

    const step = matchingSteps[0];

    const dependenciesCompleted = step.dependsOn.every(
      (dependencyId: string) =>
        mission.steps.some(
          (dependency: any) =>
            dependency?.id === dependencyId &&
            dependency.status === "completed"
        )
    );

    const nextStepStatus = dependenciesCompleted
      ? "ready"
      : "pending";

    const updatedMission = {
      ...mission,
      updatedAt: timestamp,
      steps: mission.steps.map((currentStep: any) =>
        currentStep.id === stepId
          ? {
              ...currentStep,
              status: nextStepStatus,
            }
          : currentStep
      ),
    };

    if (
      !updatedMission.steps.some(
        (currentStep: any) =>
          currentStep.status === "awaiting_approval"
      )
    ) {
      updatedMission.status = "planned";
    }

    const updatedMissionData = JSON.stringify(updatedMission);

    if (!database.batch) {
      throw new Error(
        "La base de données ne prend pas en charge les transactions batch."
      );
    }

    /*
     * Chaque garde provoque volontairement une erreur SQL
     * si l'opération précédente n'a modifié aucune ligne.
     * Une erreur dans D1 batch annule toute la transaction.
     */

    const statements = [
      database
        .prepare(
          `UPDATE missions
           SET mission_data = ?,
               status = ?,
               updated_at = ?
           WHERE id = ?
             AND user_id = ?
             AND mission_data = ?
             AND EXISTS (
               SELECT 1
               FROM action_approvals
               WHERE approval_id = ?
                 AND user_id = ?
                 AND tool_id = ?
                 AND status = 'pending'
                 AND expires_at > ?
             )`
        )
        .bind(
          updatedMissionData,
          updatedMission.status,
          timestamp,
          missionId,
          input.userId,
          missionRow.mission_data,
          input.approvalId,
          input.userId,
          RETRYABLE_AI_TOOL,
          timestamp
        ),

      database
        .prepare(
          `INSERT INTO mission_step_events (
             id,
             mission_id,
             step_id,
             user_id,
             actor_user_id,
             event_type,
             from_status,
             to_status,
             created_at
           )
           SELECT NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
           WHERE changes() = 0`
        ),

      database
        .prepare(
          `UPDATE action_approvals
           SET status = 'approved',
               approved_at = ?
           WHERE approval_id = ?
             AND user_id = ?
             AND tool_id = ?
             AND status = 'pending'
             AND expires_at > ?
             AND EXISTS (
               SELECT 1
               FROM missions
               WHERE id = ?
                 AND user_id = ?
                 AND mission_data = ?
             )`
        )
        .bind(
          timestamp,
          input.approvalId,
          input.userId,
          RETRYABLE_AI_TOOL,
          timestamp,
          missionId,
          input.userId,
          updatedMissionData
        ),

      database
        .prepare(
          `INSERT INTO mission_step_events (
             id,
             mission_id,
             step_id,
             user_id,
             actor_user_id,
             event_type,
             from_status,
             to_status,
             created_at
           )
           SELECT NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
           WHERE changes() = 0`
        ),

      database
        .prepare(
          `INSERT INTO mission_step_events (
             id,
             mission_id,
             step_id,
             user_id,
             actor_user_id,
             event_type,
             from_status,
             to_status,
             created_at
           )
           SELECT ?, ?, ?, ?, ?, 'approved',
                  'awaiting_approval', ?, ?
           WHERE EXISTS (
             SELECT 1
             FROM action_approvals
             WHERE approval_id = ?
               AND user_id = ?
               AND status = 'approved'
           )
           AND EXISTS (
             SELECT 1
             FROM missions
             WHERE id = ?
               AND user_id = ?
               AND mission_data = ?
           )`
        )
        .bind(
          crypto.randomUUID(),
          missionId,
          stepId,
          input.userId,
          input.userId,
          nextStepStatus,
          timestamp,
          input.approvalId,
          input.userId,
          missionId,
          input.userId,
          updatedMissionData
        ),

      database
        .prepare(
          `INSERT INTO mission_step_events (
             id,
             mission_id,
             step_id,
             user_id,
             actor_user_id,
             event_type,
             from_status,
             to_status,
             created_at
           )
           SELECT NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
           WHERE changes() = 0`
        ),
    ];

    await database.batch(statements);

    return {
      success: true,
      status: "approved",
    };
  }

  const approved = await database
    .prepare(
      `UPDATE action_approvals
       SET status = 'approved',
           approved_at = ?
       WHERE approval_id = ?
         AND user_id = ?
         AND status = 'pending'
         AND expires_at > ?`
    )
    .bind(
      timestamp,
      input.approvalId,
      input.userId,
      timestamp
    )
    .run();

  if ((approved.meta?.changes ?? 0) !== 1) {
    return { success: false, reason: "already_decided" };
  }

  return {
    success: true,
    status: "approved",
  };
}

/**
 * Consomme une approbation une seule fois.
 * Cette fonction ne lance jamais l'action.
 */
export async function consumeActionApproval(
  database: ApprovalDatabase,
  input: ConsumeApprovalInput,
  now = new Date()
): Promise<ConsumeApprovalResult> {
  if (
    !input.approvalId.trim() ||
    !input.userId.trim() ||
    !TOOL_ID_PATTERN.test(input.toolId)
  ) {
    return { success: false, reason: "not_available" };
  }

  try {
    validatePayload(input.payload);
  } catch {
    return { success: false, reason: "not_available" };
  }

  const payloadHash = await hashPayload(input.payload);
  const timestamp = now.toISOString();

  const expired = await database
    .prepare(
      `UPDATE action_approvals
       SET status = 'expired'
       WHERE approval_id = ?
         AND user_id = ?
         AND tool_id = ?
         AND payload_hash = ?
         AND status = 'approved'
         AND expires_at <= ?`
    )
    .bind(
      input.approvalId,
      input.userId,
      input.toolId,
      payloadHash,
      timestamp
    )
    .run();

  if ((expired.meta?.changes ?? 0) === 1) {
    return { success: false, reason: "expired" };
  }

  const consumed = await database
    .prepare(
      `UPDATE action_approvals
       SET status = 'consumed',
           consumed_at = ?
       WHERE approval_id = ?
         AND user_id = ?
         AND tool_id = ?
         AND payload_hash = ?
         AND status = 'approved'
         AND expires_at > ?`
    )
    .bind(
      timestamp,
      input.approvalId,
      input.userId,
      input.toolId,
      payloadHash,
      timestamp
    )
    .run();

  if ((consumed.meta?.changes ?? 0) !== 1) {
    return { success: false, reason: "not_available" };
  }

  return {
    success: true,
    status: "consumed",
  };
}

export interface LoadApprovedActionInput {
  approvalId: string;
  userId: string;
  beforeConsume?: (
    toolId: string,
    payload: { [key: string]: JsonValue }
  ) => void;
  beforeRetry?: (
    toolId: string,
    payload: { [key: string]: JsonValue }
  ) => Promise<boolean>;
}

export type LoadApprovedActionResult =
  | {
      success: true;
      status: "consumed";
      toolId: string;
      payload: { [key: string]: JsonValue };
      retry: boolean;
      approvalProof: ConsumedApprovalProof;
    }
  | {
      success: false;
      reason: "not_available" | "expired";
    };

/**
 * Charge une action approuvée depuis D1.
 *
 * Une approbation consommée ne peut être reprise que pour
 * mission.step.execute-ai, une seule fois, si le contrôle
 * métier confirme que l'étape est réellement en échec.
 *
 * Le navigateur ne fournit jamais le contenu à exécuter.
 */
export async function loadAndConsumeApprovedAction(
  database: ApprovalDatabase,
  input: LoadApprovedActionInput,
  now = new Date()
): Promise<LoadApprovedActionResult> {
  if (
    !input.approvalId.trim() ||
    !input.userId.trim()
  ) {
    return {
      success: false,
      reason: "not_available",
    };
  }

  const statement = database
    .prepare(
      `SELECT
         tool_id,
         action_payload,
         status,
         retry_count,
         payload_hash,
         expires_at
       FROM action_approvals
       WHERE approval_id = ?
         AND user_id = ?
       LIMIT 1`
    )
    .bind(input.approvalId, input.userId) as D1Statement & {
      first<T>(): Promise<T | null>;
    };

  const row = await statement.first<{
    tool_id: unknown;
    action_payload: unknown;
    status: unknown;
    retry_count: unknown;
    payload_hash: unknown;
    expires_at: unknown;
  }>();

  if (!row) {
    return {
      success: false,
      reason: "not_available",
    };
  }

  if (
    typeof row.tool_id !== "string" ||
    typeof row.action_payload !== "string" ||
    typeof row.payload_hash !== "string" ||
    typeof row.expires_at !== "string"
  ) {
    return {
      success: false,
      reason: "not_available",
    };
  }

  let payload: unknown;

  try {
    payload = JSON.parse(row.action_payload);
  } catch {
    return {
      success: false,
      reason: "not_available",
    };
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    return {
      success: false,
      reason: "not_available",
    };
  }

  const actionPayload = payload as {
    [key: string]: JsonValue;
  };

  if (row.status === "approved") {
    input.beforeConsume?.(row.tool_id, actionPayload);

    const result = await consumeActionApproval(
      database,
      {
        approvalId: input.approvalId,
        userId: input.userId,
        toolId: row.tool_id,
        payload: actionPayload,
      },
      now
    );

    if (!result.success) {
      return {
        success: false,
        reason: result.reason,
      };
    }

        return {
      success: true,
      status: "consumed",
      toolId: row.tool_id,
      payload: actionPayload,
      retry: row.tool_id === RETRY_AI_TOOL,
      approvalProof: createConsumedApprovalProof(),
    };
  }

  if (
    row.status !== "consumed" ||
    row.tool_id !== RETRYABLE_AI_TOOL ||
    Number(row.retry_count) !== 0 ||
    Date.parse(row.expires_at) <= now.getTime() ||
    !input.beforeRetry
  ) {
    return {
      success: false,
      reason: "not_available",
    };
  }

  const calculatedHash = await hashPayload(actionPayload);

  if (calculatedHash !== row.payload_hash) {
    return {
      success: false,
      reason: "not_available",
    };
  }

  const retryAllowed = await input.beforeRetry(
    row.tool_id,
    actionPayload
  );

  if (!retryAllowed) {
    return {
      success: false,
      reason: "not_available",
    };
  }

  const claimed = await database
    .prepare(
      `UPDATE action_approvals
       SET retry_count = 1
       WHERE approval_id = ?
         AND user_id = ?
         AND tool_id = ?
         AND payload_hash = ?
         AND status = 'consumed'
         AND retry_count = 0
         AND expires_at > ?`
    )
    .bind(
      input.approvalId,
      input.userId,
      row.tool_id,
      calculatedHash,
      now.toISOString()
    )
    .run();

  if ((claimed.meta?.changes ?? 0) !== 1) {
    return {
      success: false,
      reason: "not_available",
    };
  }

    return {
    success: true,
    status: "consumed",
    toolId: row.tool_id,
    payload: actionPayload,
    retry: true,
    approvalProof: createConsumedApprovalProof(),
  };
}
