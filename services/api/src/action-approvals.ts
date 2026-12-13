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

  const expired = await database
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

  if ((expired.meta?.changes ?? 0) === 1) {
    return { success: false, reason: "expired" };
  }

  const result = await database
    .prepare(
      `UPDATE action_approvals
       SET status = ?,
           approved_at = CASE WHEN ? = 'approved' THEN ? ELSE NULL END
       WHERE approval_id = ?
         AND user_id = ?
         AND status = 'pending'
         AND expires_at > ?`
    )
    .bind(
      input.decision,
      input.decision,
      timestamp,
      input.approvalId,
      input.userId,
      timestamp
    )
    .run();

  if ((result.meta?.changes ?? 0) === 1) {
    return {
      success: true,
      status: input.decision,
    };
  }

  return { success: false, reason: "already_decided" };
}

/**
 * Consomme une approbation une seule fois.
 *
 * Cette fonction ne lance jamais l'action.
 * Elle vérifie que l'approbation correspond exactement
 * à l'utilisateur, à l'outil et au contenu transmis.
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
}

export type LoadApprovedActionResult =
  | {
      success: true;
      status: "consumed";
      toolId: string;
      payload: { [key: string]: JsonValue };
    }
  | {
      success: false;
      reason: "not_available" | "expired";
    };

/**
 * Récupère l'action approuvée depuis D1,
 * puis consomme son approbation une seule fois.
 *
 * Le navigateur ne fournit jamais le contenu à exécuter.
 * Cette fonction ne lance pas elle-même l'action.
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
      `SELECT tool_id, action_payload, status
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
  }>();

  if (!row || row.status !== "approved") {
    return {
      success: false,
      reason: "not_available",
    };
  }

  if (
    typeof row.tool_id !== "string" ||
    typeof row.action_payload !== "string"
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
  input.beforeConsume?.(
    row.tool_id,
    payload as { [key: string]: JsonValue }
  );
  const result = await consumeActionApproval(
    database,
    {
      approvalId: input.approvalId,
      userId: input.userId,
      toolId: row.tool_id,
      payload: payload as { [key: string]: JsonValue },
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
    payload: payload as { [key: string]: JsonValue },
  };
}
