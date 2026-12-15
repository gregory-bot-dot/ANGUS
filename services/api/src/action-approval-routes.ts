import { authenticateRequest } from “./auth.js”;
import { buildAuthenticatedContext } from “./context.js”;
import type { PermissionsDatabase } from “./permissions.js”;
import type { MissionDatabase } from “./mission-store.js”;
import {
createActionApproval,
decideActionApproval,
type ApprovalDatabase,
type JsonValue,
} from “./action-approvals.js”;

interface ActionApprovalEnvironment {
ANGUS_FIREBASE_PROJECT_ID: string;
DB: PermissionsDatabase & ApprovalDatabase & MissionDatabase;
}

interface ApprovalListRow {
approval_id: unknown;
tool_id: unknown;
status: unknown;
created_at: unknown;
expires_at: unknown;
approved_at: unknown;
consumed_at: unknown;
}

const API_PREFIX = “/api/v1”;
const BASE_PATH = ${API_PREFIX}/action-approvals;
const MAX_REQUEST_BYTES = 40 * 1024;
const DEFAULT_LIST_LIMIT = 50;
const MAX_LIST_LIMIT = 100;
const TOOL_ID_PATTERN = /^[a-z](?:[.-][a-z0-9]+)$/;
const MISSION_STEP_AI_TOOL = “mission.step.execute-ai”;

function jsonError(
code: string,
message: string,
status: number
): Response {
return Response.json(
{ status: “error”, code, message },
{ status }
);
}

function hasActionPermission(
permissions: readonly string[]
): boolean {
return (
permissions.includes(“modify”) ||
permissions.includes(“sensitive”)
);
}

async function readJsonBody(
request: Request
): Promise<Record<string, unknown> | null> {
try {
const body = await request.text();

if (
  new TextEncoder().encode(body).byteLength >
  MAX_REQUEST_BYTES
) {
  return null;
}
const parsed: unknown = JSON.parse(body);
if (
  !parsed ||
  typeof parsed !== "object" ||
  Array.isArray(parsed)
) {
  return null;
}
return parsed as Record<string, unknown>;

} catch {
return null;
}
}

async function isMissionStepAwaitingApproval(
database: MissionDatabase,
userId: string,
payload: Record<string, unknown>
): Promise {
const missionId = payload.missionId;
const stepId = payload.stepId;

if (
typeof missionId !== “string” ||
!missionId.trim() ||
missionId.length > 128 ||
typeof stepId !== “string” ||
!stepId.trim() ||
stepId.length > 128
) {
return false;
}

const result = await database
.prepare(
SELECT mission_data FROM missions WHERE id = ? AND user_id = ? LIMIT 1
)
.bind(missionId, userId)
.all<{ mission_data: unknown }>();

const row = result.results?.[0];

if (typeof row?.mission_data !== “string”) {
return false;
}

let mission: unknown;

try {
mission = JSON.parse(row.mission_data);
} catch {
return false;
}

if (
!mission ||
typeof mission !== “object” ||
!(“id” in mission) ||
!(“userId” in mission) ||
!(“status” in mission) ||
!(“steps” in mission) ||
mission.id !== missionId ||
mission.userId !== userId ||
mission.status !== “awaiting_approval” ||
!Array.isArray(mission.steps)
) {
return false;
}

const matchingSteps = mission.steps.filter(
(step: unknown) =>
step &&
typeof step === “object” &&
“id” in step &&
step.id === stepId
);

if (matchingSteps.length !== 1) {
return false;
}

const step = matchingSteps[0];

return (
typeof step === “object” &&
step !== null &&
“missionId” in step &&
“status” in step &&
step.missionId === missionId &&
step.status === “awaiting_approval”
);
}

async function listActionApprovals(
database: ApprovalDatabase,
userId: string,
limit: number
): Promise<ApprovalListRow[]> {
const statement = database
.prepare(
SELECT approval_id, tool_id, status, created_at, expires_at, approved_at, consumed_at FROM action_approvals WHERE user_id = ? ORDER BY created_at DESC LIMIT ?
)
.bind(userId, limit) as unknown as {
all(): Promise<{ results?: T[] }>;
};

const result = await statement.all();

if (!Array.isArray(result.results)) {
throw new Error(“Résultat des approbations invalide.”);
}

return result.results;
}

export async function handleActionApprovalRequest(
request: Request,
env: ActionApprovalEnvironment
): Promise<Response | null> {
const url = new URL(request.url);
const isBasePath = url.pathname === BASE_PATH;

const decisionMatch = url.pathname.match(
/^/api/v1/action-approvals/([^/]+)/decision$/
);

if (!isBasePath && !decisionMatch) {
return null;
}

if (
request.method !== “GET” &&
request.method !== “POST”
) {
return jsonError(
“METHOD_NOT_ALLOWED”,
“Méthode non autorisée.”,
405
);
}

if (request.method === “GET” && !isBasePath) {
return jsonError(
“METHOD_NOT_ALLOWED”,
“Méthode non autorisée.”,
405
);
}

if (request.method === “POST” && !isBasePath && !decisionMatch) {
return jsonError(
“METHOD_NOT_ALLOWED”,
“Méthode non autorisée.”,
405
);
}

const identity = await authenticateRequest(request, env);

if (!identity) {
return jsonError(
“UNAUTHORIZED”,
“Authentification requise.”,
401
);
}

let context;

try {
context = await buildAuthenticatedContext(
identity,
env.DB
);
} catch {
return jsonError(
“PERMISSIONS_UNAVAILABLE”,
“Impossible de vérifier les permissions.”,
503
);
}

if (request.method === “GET”) {
if (!context.permissions.includes(“read”)) {
return jsonError(
“FORBIDDEN”,
“La permission read est nécessaire.”,
403
);
}

const rawLimit = url.searchParams.get("limit");
let limit = DEFAULT_LIST_LIMIT;
if (rawLimit !== null) {
  if (!/^\d+$/.test(rawLimit)) {
    return jsonError(
      "INVALID_LIMIT",
      "La limite doit être un nombre entier entre 1 et 100.",
      400
    );
  }
  limit = Number(rawLimit);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_LIST_LIMIT
  ) {
    return jsonError(
      "INVALID_LIMIT",
      "La limite doit être comprise entre 1 et 100.",
      400
    );
  }
}
try {
  const approvals = await listActionApprovals(
    env.DB,
    identity.userId,
    limit
  );
  return Response.json({
    status: "success",
    approvals,
    metadata: {
      count: approvals.length,
      limit,
    },
  });
} catch {
  return jsonError(
    "APPROVAL_STORAGE_UNAVAILABLE",
    "Impossible de consulter les demandes d’approbation.",
    503
  );
}

}

if (!hasActionPermission(context.permissions)) {
return jsonError(
“FORBIDDEN”,
“Une permission modify ou sensitive est nécessaire.”,
403
);
}

const input = await readJsonBody(request);

if (!input) {
return jsonError(
“INVALID_REQUEST”,
“Corps JSON invalide ou trop volumineux.”,
400
);
}

if (isBasePath) {
if (
typeof input.toolId !== “string” ||
!TOOL_ID_PATTERN.test(input.toolId) ||
!input.payload ||
typeof input.payload !== “object” ||
Array.isArray(input.payload)
) {
return jsonError(
“INVALID_APPROVAL”,
“Identifiant d’outil ou contenu d’action invalide.”,
400
);
}

if (input.toolId === MISSION_STEP_AI_TOOL) {
  let validStep: boolean;
  try {
    validStep = await isMissionStepAwaitingApproval(
      env.DB,
      identity.userId,
      input.payload as Record<string, unknown>
    );
  } catch {
    return jsonError(
      "MISSION_STORAGE_UNAVAILABLE",
      "Impossible de vérifier l’étape de mission.",
      503
    );
  }
  if (!validStep) {
    return jsonError(
      "MISSION_STEP_NOT_APPROVABLE",
      "Cette étape n’appartient pas à une mission en attente d’approbation ou son état a changé.",
      409
    );
  }
}
try {
  const approval = await createActionApproval(
    env.DB,
    {
      userId: identity.userId,
      toolId: input.toolId,
      payload: input.payload as {
        [key: string]: JsonValue;
      },
    }
  );
  return Response.json(
    {
      status: "success",
      approval,
    },
    { status: 201 }
  );
} catch {
  return jsonError(
    "APPROVAL_UNAVAILABLE",
    "Impossible de créer la demande d’approbation.",
    503
  );
}

}

if (
typeof input.decision !== “string” ||
(
input.decision !== “approved” &&
input.decision !== “rejected”
)
) {
return jsonError(
“INVALID_DECISION”,
“La décision doit être approved ou rejected.”,
400
);
}

try {
const result = await decideActionApproval(
env.DB,
{
approvalId: decisionMatch![1],
userId: identity.userId,
decision: input.decision,
}
);

if (!result.success) {
  const status = result.reason === "expired" ? 410 : 409;
  return jsonError(
    result.reason === "expired"
      ? "APPROVAL_EXPIRED"
      : "APPROVAL_ALREADY_DECIDED",
    result.reason === "expired"
      ? "Cette demande a expiré."
      : "Cette demande est introuvable ou a déjà été traitée.",
    status
  );
}
return Response.json({
  status: "success",
  approval: result,
});

} catch {
return jsonError(
“APPROVAL_UNAVAILABLE”,
“Impossible de traiter cette décision.”,
503
);
}
}