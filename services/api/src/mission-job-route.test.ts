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
    expect(mocks.runMissionAdvance).toHaveBeenCalledWith(env, identity, "mission", undefined);
    expect(row()?.status).toBe("completed");
    await processMissionJob(env, { jobId: job.id });
    expect(mocks.runMissionAdvance).toHaveBeenCalledTimes(1);
    const status = await handleMissionJobRequest(request("GET"), env);
    expect((await status?.json()).job).toMatchObject({ status: "completed", outcome: "mission_completed" });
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
