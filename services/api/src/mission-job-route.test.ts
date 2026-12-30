import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  getMission: vi.fn(),
  transitionMissionStep: vi.fn(),
  runMissionAdvance: vi.fn(),
}));
vi.mock("./auth.js", () => ({ authenticateRequest: mocks.authenticateRequest }));
vi.mock("./context.js", () => ({ buildAuthenticatedContext: mocks.buildAuthenticatedContext }));
vi.mock("./mission-store.js", () => ({ getMission: mocks.getMission }));
vi.mock("./mission-step-store.js", () => ({ transitionMissionStep: mocks.transitionMissionStep }));
vi.mock("./mission-advance-route.js", () => ({ runMissionAdvance: mocks.runMissionAdvance }));
import { handleMissionJobRequest, processMissionJob, type MissionJobEnvironment } from "./mission-job-route.js";

const identity = { userId: "owner", issuer: "firebase", authenticatedAt: "2026-12-30T00:00:00Z" };
const safeMission = { id: "mission", userId: "owner", status: "planned", updatedAt: new Date().toISOString(),
  steps: [{ id: "s1", status: "ready", requiredPermissions: ["read"], dependsOn: [] }] };
function fixture() {
  let row: Record<string, any> | undefined;
  const send = vi.fn().mockResolvedValue(undefined);
  const db = { prepare(sql: string) {
    let values: any[] = [];
    return {
      bind(...args: any[]) { values = args; return this; },
      async all() {
        const match = sql.includes("WHERE id = ?") ? row?.id === values[0] : row?.user_id === values[0] && row?.mission_id === values[1];
        return { results: match && row ? [{ ...row }] : [] };
      },
      async run() {
        if (sql.startsWith("INSERT")) {
          if (row && ["queued", "running"].includes(row.status)) return { meta: { changes: 0 } };
          const [id, mission_id, user_id, issuer, authenticated_at, retry_step_id, created_at, updated_at] = values;
          row = { id, mission_id, user_id, issuer, authenticated_at, retry_step_id, created_at, updated_at, status: "queued", outcome: null, error: null };
          return { meta: { changes: 1 } };
        }
        if (sql.startsWith("UPDATE ai_mission_jobs SET id = ?")) {
          const [id, retry_step_id, updated_at, oldId] = values;
          if (!row || row.id !== oldId || row.status !== "running") return { meta: { changes: 0 } };
          row = { ...row, id, retry_step_id, updated_at, status: "queued", outcome: sql.includes("continuation_scheduled") ? "continuation_scheduled" : "retry_scheduled", error: null };
          return { meta: { changes: 1 } };
        }
        const [status, outcome, error, updated_at, id, from] = values;
        if (!row || row.id !== id || row.status !== from) return { meta: { changes: 0 } };
        row = { ...row, status, outcome, error, updated_at };
        return { meta: { changes: 1 } };
      },
    };
  }};
  return { env: { DB: db, MISSION_QUEUE: { send }, ANGUS_FIREBASE_PROJECT_ID: "test" } as unknown as MissionJobEnvironment, send, row: () => row };
}
function request(method = "POST", body: object = {}) {
  return new Request("https://angus.test/api/v1/missions/mission/job", { method, headers: { Authorization: "Bearer test" },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}) });
}

describe("mission background jobs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue({ permissions: ["read", "prepare"] });
    mocks.getMission.mockResolvedValue(safeMission);
    mocks.transitionMissionStep.mockResolvedValue({ status: "updated" });
    mocks.runMissionAdvance.mockResolvedValue(Response.json({ status: "success", outcome: "mission_completed" }));
  });

  it("accepts quickly, doesn't call AI from HTTP, deduplicates launches and completes via consumer", async () => {
    const { env, send, row } = fixture();
    const response = await handleMissionJobRequest(request(), env);
    expect(response?.status).toBe(202);
    const job = (await response?.json()).job;
    expect(job.status).toBe("queued");
    expect(send).toHaveBeenCalledWith({ jobId: job.id });
    expect(mocks.runMissionAdvance).not.toHaveBeenCalled();
    const duplicate = await handleMissionJobRequest(request(), env);
    expect((await duplicate?.json()).job.id).toBe(job.id);
    expect(send).toHaveBeenCalledTimes(1);
    await processMissionJob(env, { jobId: job.id });
    expect(mocks.runMissionAdvance).toHaveBeenCalledWith(env, identity, "mission", undefined, { background: true });
    expect(row()?.status).toBe("completed");
    await processMissionJob(env, { jobId: job.id });
    expect(mocks.runMissionAdvance).toHaveBeenCalledTimes(1);
    const status = await handleMissionJobRequest(request("GET"), env);
    expect((await status?.json()).job).toMatchObject({ status: "completed", outcome: "mission_completed" });
  });

  it("schedules a bounded delayed retry for a safe step with a cooldown", async () => {
    const { env, send, row } = fixture();
    const response = await handleMissionJobRequest(request(), env);
    const job = (await response?.json()).job;
    mocks.runMissionAdvance.mockResolvedValueOnce(Response.json({ status: "success", outcome: "step_failed" }));
    mocks.getMission.mockResolvedValueOnce(safeMission).mockResolvedValueOnce({
      ...safeMission, status: "failed", steps: [{ ...safeMission.steps[0], status: "failed", retryNotBeforeMs: Date.now() + 60_000 }],
    });
    await processMissionJob(env, { jobId: job.id });
    expect(row()?.status).toBe("queued");
    expect(row()?.id).not.toBe(job.id);
    expect(send).toHaveBeenLastCalledWith({ jobId: row()?.id, attempt: 1 }, { delaySeconds: expect.any(Number) });
    await processMissionJob(env, { jobId: job.id });
    expect(mocks.runMissionAdvance).toHaveBeenCalledTimes(1);
  });

  it("continues safe ready work after a successful batch", async () => {
    const { env, send, row } = fixture();
    const response = await handleMissionJobRequest(request(), env);
    const job = (await response?.json()).job;
    mocks.runMissionAdvance.mockResolvedValueOnce(Response.json({ status: "success", outcome: "step_completed", nextAction: { action: "execute", stepId: "s1" } }));
    await processMissionJob(env, { jobId: job.id });
    expect(row()?.status).toBe("queued");
    expect(row()?.retry_step_id).toBeNull();
    expect(row()?.outcome).toBe("continuation_scheduled");
    expect(send).toHaveBeenLastCalledWith({ jobId: row()?.id, attempt: 0, continuation: 1 });
  });

  it("does not chain a stale ready decision after a new clarification or approval", async () => {
    const { env, send, row } = fixture();
    const response = await handleMissionJobRequest(request(), env);
    const job = (await response?.json()).job;
    mocks.runMissionAdvance.mockResolvedValueOnce(Response.json({ status: "success", outcome: "step_limit_reached", nextAction: { action: "execute", stepId: "s1" } }));
    mocks.getMission.mockResolvedValueOnce(safeMission).mockResolvedValueOnce({
      ...safeMission, status: "awaiting_input", steps: [{ ...safeMission.steps[0], status: "needs_input" }],
    });
    await processMissionJob(env, { jobId: job.id });
    expect(send).toHaveBeenCalledTimes(1);
    expect(row()?.status).toBe("completed");
  });

  it("allows all twenty planned steps but bounds continuation", async () => {
    const { env, send, row } = fixture();
    const response = await handleMissionJobRequest(request(), env);
    const job = (await response?.json()).job;
    mocks.runMissionAdvance.mockImplementation(async () => Response.json({ status: "success", outcome: "step_limit_reached", nextAction: { action: "execute", stepId: "s1" } }));
    await processMissionJob(env, { jobId: job.id, continuation: 18 });
    expect(send).toHaveBeenLastCalledWith({ jobId: row()?.id, attempt: 0, continuation: 19 });
    await processMissionJob(env, { jobId: row()!.id, continuation: 19 });
    expect(send).toHaveBeenCalledTimes(2);
    expect(row()?.status).toBe("completed");
  });

  it("does not enqueue jobs without permission or for an inaccessible mission", async () => {
    const { env, send } = fixture();
    mocks.buildAuthenticatedContext.mockResolvedValueOnce({ permissions: ["read"] });
    expect((await handleMissionJobRequest(request(), env))?.status).toBe(403);
    mocks.getMission.mockResolvedValueOnce(null);
    expect((await handleMissionJobRequest(request(), env))?.status).toBe(404);
    expect(send).not.toHaveBeenCalled();
  });

  it("never enqueues a sensitive retry or a second already-running step", async () => {
    const { env, send } = fixture();
    mocks.getMission.mockResolvedValueOnce({ ...safeMission, status: "failed", steps: [{ id: "s1", status: "failed", requiredPermissions: ["modify"], dependsOn: [] }] });
    expect((await handleMissionJobRequest(request("POST", { retryStepId: "s1" }), env))?.status).toBe(409);
    mocks.getMission.mockResolvedValueOnce({ ...safeMission, status: "running", steps: [{ id: "s1", status: "running", requiredPermissions: ["read"], dependsOn: [] }] });
    expect((await handleMissionJobRequest(request(), env))?.status).toBe(409);
    expect(send).not.toHaveBeenCalled();
  });

  it("releases a failed enqueue so the user can launch again", async () => {
    const { env, send, row } = fixture();
    send.mockRejectedValueOnce(new Error("queue down"));
    expect((await handleMissionJobRequest(request(), env))?.status).toBe(503);
    expect(row()?.status).toBe("failed");
    expect((await handleMissionJobRequest(request(), env))?.status).toBe(202);
  });

  it("only recovers safe running work explicitly after the stale window", async () => {
    const { env, send } = fixture();
    const running = { ...safeMission, status: "running", steps: [{ id: "s1", status: "running", requiredPermissions: ["read"], dependsOn: [] }] };
    mocks.getMission.mockResolvedValueOnce(running);
    expect((await handleMissionJobRequest(request("POST", { recover: true }), env))?.status).toBe(409);
    mocks.getMission.mockResolvedValueOnce({ ...running, updatedAt: new Date(Date.now() - 17 * 60 * 1000).toISOString() });
    expect((await handleMissionJobRequest(request("POST", { recover: true }), env))?.status).toBe(200);
    expect(mocks.transitionMissionStep).toHaveBeenCalledWith(env.DB, expect.objectContaining({ stepId: "s1", transition: "fail", userId: "owner" }));
    expect(send).not.toHaveBeenCalled();
  });
});
