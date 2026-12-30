import type { AuthenticatedIdentity } from "../../../packages/contracts/src/index.js";
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import { getMission } from "./mission-store.js";
import { transitionMissionStep } from "./mission-step-store.js";
import { runMissionAdvance, type MissionAdvanceEnvironment } from "./mission-advance-route.js";

export interface MissionJobMessage { jobId: string; attempt?: number; continuation?: number }
export interface MissionJobEnvironment extends MissionAdvanceEnvironment {
  MISSION_QUEUE?: { send(message: MissionJobMessage, options?: { delaySeconds?: number }): Promise<void> };
}
interface JobRow {
  id: string;
  mission_id: string;
  user_id: string;
  issuer: string;
  authenticated_at: string;
  retry_step_id: string | null;
  status: "queued" | "running" | "completed" | "failed";
  outcome: string | null;
  error: string | null;
  created_at: number;
  updated_at: number;
}
const ROUTE = /^\/api\/v1\/missions\/([^/]+)\/job$/;
// Queue consumers have a 15 minute wall-time bound. Never relaunch ambiguous
// work before that bound; a user must explicitly recover interrupted work.
const STALE_MS = 16 * 60 * 1000;
const ACTIVE = new Set(["queued", "running"]);
// Mission plans are limited to 20 steps; allow up to 20 chained deliveries.
const MAX_CONTINUATIONS = 19;

function error(code: string, message: string, status: number) {
  return Response.json({ status: "error", code, message }, { status });
}
function publicJob(row: JobRow | undefined) {
  if (!row) return null;
  const interrupted = ACTIVE.has(row.status) && Date.now() - row.updated_at >= STALE_MS;
  return { id: row.id, status: interrupted ? "interrupted" : row.status,
    outcome: row.outcome, error: row.error, createdAt: row.created_at, updatedAt: row.updated_at,
    retryStepId: row.retry_step_id };
}
async function latest(env: MissionJobEnvironment, userId: string, missionId: string) {
  const result = await env.DB.prepare("SELECT * FROM ai_mission_jobs WHERE user_id = ? AND mission_id = ?")
    .bind(userId, missionId).all<JobRow>();
  return result.results?.[0];
}
async function transitionJob(env: MissionJobEnvironment, id: string, from: string, to: string, outcome: string | null = null, message: string | null = null) {
  return env.DB.prepare("UPDATE ai_mission_jobs SET status = ?, outcome = ?, error = ?, updated_at = ? WHERE id = ? AND status = ?")
    .bind(to, outcome, message, Date.now(), id, from).run();
}

export async function handleMissionJobRequest(request: Request, env: MissionJobEnvironment): Promise<Response | null> {
  const match = ROUTE.exec(new URL(request.url).pathname);
  if (!match) return null;
  if (!["GET", "POST"].includes(request.method)) return error("METHOD_NOT_ALLOWED", "Méthode non autorisée.", 405);
  let missionId: string;
  try { missionId = decodeURIComponent(match[1]); }
  catch { return error("INVALID_MISSION_ID", "Identifiant de mission invalide.", 400); }
  if (!missionId.trim() || missionId.length > 128 || missionId.includes("/")) return error("INVALID_MISSION_ID", "Identifiant de mission invalide.", 400);
  const identity = await authenticateRequest(request, env);
  if (!identity) return error("UNAUTHORIZED", "Authentification requise.", 401);
  try {
    const context = await buildAuthenticatedContext(identity, env.DB);
    if (!context.permissions.includes("read") || !context.permissions.includes("prepare")) {
      return error("FORBIDDEN", "Permissions read et prepare nécessaires.", 403);
    }
    const mission = await getMission(env.DB, identity.userId, missionId);
    if (!mission) return error("NOT_FOUND", "Mission introuvable.", 404);
    const previous = await latest(env, identity.userId, missionId);
    const running = mission.steps.filter(step => step.status === "running");
    const safeRunning = running.length > 0 && running.every(step => !step.requiredPermissions.some(p => p === "modify" || p === "sensitive"));
    const canRecover = safeRunning && Date.now() - Date.parse(mission.updatedAt) >= STALE_MS &&
      (!previous || !ACTIVE.has(previous.status) || Date.now() - previous.updated_at >= STALE_MS);
    if (request.method === "GET") return Response.json({ status: "success", job: publicJob(previous), canRecover });
    if (!env.MISSION_QUEUE) return error("BACKGROUND_UNAVAILABLE", "La file de missions n'est pas configurée.", 503);
    let body: { retryStepId?: string; recover?: boolean } = {};
    try {
      const raw = await request.text();
      if (raw.trim()) body = JSON.parse(raw);
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => key !== "retryStepId" && key !== "recover") ||
          (body.retryStepId !== undefined && (typeof body.retryStepId !== "string" || !body.retryStepId.trim() || body.retryStepId.length > 128 || body.retryStepId.includes("/"))) ||
          (body.recover !== undefined && typeof body.recover !== "boolean") ||
          (body.recover && body.retryStepId)) throw new Error("invalid");
    } catch { return error("INVALID_JOB_REQUEST", "Demande invalide.", 400); }

    if (body.recover === true) {
      if (!canRecover) return error("RECOVERY_NOT_READY", "La mission n'est pas récupérable pour le moment.", 409);
      if (previous && ACTIVE.has(previous.status)) await transitionJob(env, previous.id, previous.status, "failed", "interrupted", "Traitement interrompu.");
      for (const step of running) {
        const result = await transitionMissionStep(env.DB, { missionId, stepId: step.id, userId: identity.userId,
          transition: "fail", error: "Traitement précédent interrompu. Relance cette étape pour reprendre." });
        if (result.status !== "updated") return error("RECOVERY_CONFLICT", "La mission a changé ; actualise son état.", 409);
      }
      return Response.json({ status: "success", outcome: "recovered" });
    }
    if (previous && ACTIVE.has(previous.status)) {
      if (Date.now() - previous.updated_at < STALE_MS) {
        return Response.json({ status: "success", job: publicJob(previous), alreadyActive: true }, { status: 202 });
      }
      if (running.length) return error("RECOVERY_REQUIRED", "Le traitement précédent est interrompu. Récupère la mission avant de reprendre.", 409);
      await transitionJob(env, previous.id, previous.status, "failed", "interrupted", "Traitement interrompu.");
    }
    if (running.length) return error("MISSION_RUNNING", "Une étape est déjà en cours. Actualise la mission avant de relancer.", 409);
    if (!["planned", "running", "failed"].includes(mission.status)) return error("MISSION_NOT_READY", "Mission non disponible pour exécution.", 409);
    if (body.retryStepId) {
      const step = mission.steps.find(candidate => candidate.id === body.retryStepId);
      if (!step || step.status !== "failed" || step.requiredPermissions.some(p => p === "modify" || p === "sensitive") ||
          !step.dependsOn.every(id => mission.steps.some(candidate => candidate.id === id && candidate.status === "completed"))) {
        return error("STEP_NOT_READY", "Étape non relançable.", 409);
      }
      if (step.retryNotBeforeMs && step.retryNotBeforeMs > Date.now()) return error("RETRY_COOLDOWN", "Reprise possible après " + new Date(step.retryNotBeforeMs).toISOString(), 409);
    }
    const id = crypto.randomUUID();
    const now = Date.now();
    const inserted = await env.DB.prepare(
      "INSERT INTO ai_mission_jobs (id, mission_id, user_id, issuer, authenticated_at, retry_step_id, status, outcome, error, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'queued', NULL, NULL, ?, ?) ON CONFLICT(user_id, mission_id) DO UPDATE SET id=excluded.id, issuer=excluded.issuer, authenticated_at=excluded.authenticated_at, retry_step_id=excluded.retry_step_id, status='queued', outcome=NULL, error=NULL, created_at=excluded.created_at, updated_at=excluded.updated_at WHERE ai_mission_jobs.status NOT IN ('queued','running')"
    ).bind(id, missionId, identity.userId, identity.issuer, identity.authenticatedAt, body.retryStepId ?? null, now, now).run();
    const row = await latest(env, identity.userId, missionId);
    if (inserted.meta?.changes !== 1 || row?.id !== id) return Response.json({ status: "success", job: publicJob(row), alreadyActive: true }, { status: 202 });
    try { await env.MISSION_QUEUE.send({ jobId: id }); }
    catch {
      await transitionJob(env, id, "queued", "failed", "enqueue_failed", "Envoi dans la file impossible. Réessaie.");
      return error("QUEUE_UNAVAILABLE", "Envoi dans la file impossible.", 503);
    }
    return Response.json({ status: "success", job: publicJob(row) }, { status: 202 });
  } catch {
    return error("MISSION_JOB_UNAVAILABLE", "Suivi de mission en arrière-plan indisponible.", 503);
  }
}

/** Queue messages carry only a job ID; the server-owned job records the verified identity.
 * Permissions and mission ownership are checked again by runMissionAdvance.
 * Atomic claim makes duplicate delivery harmless. No retry of unknown partial AI work. */
export async function processMissionJob(env: MissionJobEnvironment, body: MissionJobMessage): Promise<void> {
  if (!body || typeof body.jobId !== "string" || body.jobId.length > 128) return;
  const result = await env.DB.prepare("SELECT * FROM ai_mission_jobs WHERE id = ?").bind(body.jobId).all<JobRow>();
  const row = result.results?.[0];
  if (!row || row.status !== "queued") return;
  const claim = await transitionJob(env, row.id, "queued", "running");
  if (claim.meta?.changes !== 1) return;
  try {
    const mission = await getMission(env.DB, row.user_id, row.mission_id);
    if (!mission || mission.steps.some(step => step.status === "running")) {
      await transitionJob(env, row.id, "running", "failed", "mission_not_ready", "Mission introuvable ou déjà en cours.");
      return;
    }
    const identity: AuthenticatedIdentity = { userId: row.user_id, issuer: row.issuer, authenticatedAt: row.authenticated_at };
    const response = await runMissionAdvance(env, identity, row.mission_id, row.retry_step_id ?? undefined, { background: true });
    const payload = await response.json() as { outcome?: string; message?: string; status?: string; nextAction?: { action?: string; stepId?: string } };
    const failed = !response.ok || payload.status === "error" || payload.outcome === "step_failed";
    const attempt = body.attempt ?? 0;
    if (failed && payload.outcome === "step_failed" && env.MISSION_QUEUE &&
        Number.isInteger(attempt) && attempt >= 0 && attempt < 3) {
      const current = await getMission(env.DB, row.user_id, row.mission_id);
      const now = Date.now();
      const candidate = current?.steps.find(step => step.status === "failed" &&
        typeof step.retryNotBeforeMs === "number" && step.retryNotBeforeMs > now &&
        step.retryNotBeforeMs <= now + 600_000 &&
        !step.requiredPermissions.some(p => p === "modify" || p === "sensitive") &&
        step.dependsOn.every(id => current.steps.some(dep => dep.id === id && dep.status === "completed")));
      if (candidate && !current?.steps.some(step => step.status === "running")) {
        const nextId = crypto.randomUUID();
        const delaySeconds = Math.ceil((candidate.retryNotBeforeMs! - now) / 1000) + 2;
        const scheduled = await env.DB.prepare("UPDATE ai_mission_jobs SET id = ?, retry_step_id = ?, status = 'queued', outcome = 'retry_scheduled', error = NULL, updated_at = ? WHERE id = ? AND status = 'running'")
          .bind(nextId, candidate.id, now, row.id).run();
        if (scheduled.meta?.changes === 1) {
          try { await env.MISSION_QUEUE.send({ jobId: nextId, attempt: attempt + 1, ...(body.continuation ? { continuation: body.continuation } : {}) }, { delaySeconds }); }
          catch { await transitionJob(env, nextId, "queued", "failed", "enqueue_failed", "Reprise automatique indisponible. Relance manuellement."); }
          return;
        }
      }
    }
    const continuation = body.continuation ?? 0;
    if (!failed && payload.status === "success" && env.MISSION_QUEUE &&
        ["step_completed", "steps_completed", "step_limit_reached"].includes(payload.outcome ?? "") &&
        payload.nextAction?.action === "execute" && Number.isInteger(continuation) && continuation >= 0 && continuation < MAX_CONTINUATIONS) {
      const current = await getMission(env.DB, row.user_id, row.mission_id);
      const next = current?.steps.find(step => step.id === payload.nextAction?.stepId);
      if (next?.status === "ready" && current && ["planned", "running"].includes(current.status) &&
          !current.steps.some(step => ["running", "failed", "needs_input", "awaiting_approval"].includes(step.status)) &&
          !next.requiredPermissions.some(p => p === "modify" || p === "sensitive") &&
          next.dependsOn.every(id => current.steps.some(dep => dep.id === id && dep.status === "completed"))) {
        const nextId = crypto.randomUUID();
        const scheduled = await env.DB.prepare("UPDATE ai_mission_jobs SET id = ?, retry_step_id = ?, status = 'queued', outcome = 'continuation_scheduled', error = NULL, updated_at = ? WHERE id = ? AND status = 'running'")
          .bind(nextId, null, Date.now(), row.id).run();
        if (scheduled.meta?.changes === 1) {
          try { await env.MISSION_QUEUE.send({ jobId: nextId, attempt: 0, continuation: continuation + 1 }); }
          catch { await transitionJob(env, nextId, "queued", "failed", "enqueue_failed", "Poursuite automatique indisponible. Relance manuellement."); }
          return;
        }
      }
    }
    await transitionJob(env, row.id, "running", failed ? "failed" : "completed", payload.outcome ?? null,
      failed ? (payload.message ?? "Une étape a échoué. Consulte la mission.").slice(0, 1000) : null);
  } catch {
    await transitionJob(env, row.id, "running", "failed", "interrupted", "Le traitement a été interrompu. Actualise la mission.");
  }
}
