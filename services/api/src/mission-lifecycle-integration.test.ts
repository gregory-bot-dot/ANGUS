import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Mission } from "../../../packages/contracts/src/index.js";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  AIHubProvider: vi.fn(),
}));

vi.mock("./auth.js", () => ({
  authenticateRequest: mocks.authenticateRequest,
}));
vi.mock("./context.js", () => ({
  buildAuthenticatedContext: mocks.buildAuthenticatedContext,
}));
vi.mock("./providers/ai-hub.js", () => ({
  AIHubProvider: mocks.AIHubProvider,
}));

import { handleMissionAdvanceRequest } from "./mission-advance-route.js";
import { getMission, saveMission } from "./mission-store.js";
import { listMissionStepEvents } from "./mission-step-event-store.js";

const identity = {
  userId: "lifecycle-integration-user",
  issuer: "firebase",
  authenticatedAt: "2026-12-25T10:00:00.000Z",
};

describe("ANGUS — cycle de vie d'une mission avec D1", () => {
  beforeAll(async () => {
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `).run();

    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS missions (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        project_id TEXT REFERENCES projects(id),
        title TEXT NOT NULL,
        objective TEXT NOT NULL,
        status TEXT NOT NULL,
        mission_data TEXT NOT NULL CHECK (json_valid(mission_data)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        completed_at TEXT
      )
    `).run();
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS mission_step_events (
        id TEXT PRIMARY KEY NOT NULL,
        mission_id TEXT NOT NULL,
        step_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        actor_user_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        from_status TEXT NOT NULL,
        to_status TEXT NOT NULL,
        created_at TEXT NOT NULL
      )
    `).run();
  });

  it("crée, avance, termine et relit une mission sans la réexécuter", async () => {
    const suffix = crypto.randomUUID();
    const missionId = `lifecycle-${suffix}`;
    const stepId = `step-${suffix}`;
    const userId = identity.userId;
    const now = new Date().toISOString();
    const mission: Mission = {
      id: missionId,
      userId,
      title: "Test de cycle complet",
      objective: "Produire une synthèse simple.",
      status: "planned",
      createdAt: now,
      updatedAt: now,
      steps: [{
        id: stepId,
        missionId,
        title: "Rédiger la synthèse",
        description: "Rédiger une synthèse courte à partir de l'objectif.",
        status: "ready",
        skillIds: [],
        toolIds: [],
        requiredPermissions: ["prepare"],
        dependsOn: [],
      }],
    };
    const provider = {
      id: "integration-test",
      model: "test-model",
      generate: vi.fn(async ({ message }: { message: string }) =>
        message.includes("VÉRIFICATEUR INDÉPENDANT")
          ? JSON.stringify({ verdict: "pass", feedback: "Résultat conforme." })
          : "Synthèse produite pour le test.",
      ),
    };

    mocks.authenticateRequest.mockResolvedValue(identity);
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["read", "prepare"],
    });
    mocks.AIHubProvider.mockImplementation(class {
      id = provider.id;
      model = provider.model;
      generate = provider.generate;
    });

    try {
      await saveMission(env.DB, userId, mission);
      expect(await getMission(env.DB, userId, missionId)).toEqual(mission);

      const response = await handleMissionAdvanceRequest(
        new Request(`https://angus.test/api/v1/missions/${missionId}/advance`, {
          method: "POST",
          headers: { Authorization: "Bearer integration-test" },
        }),
        {
          ANGUS_FIREBASE_PROJECT_ID: "angus-55e6d",
          DB: env.DB as never,
        },
      );
      const result = await response?.json();

      expect(response.status).toBe(200);
      expect(result.status).toBe("success");
      expect(result.outcome).toBe("mission_completed");
      expect(result.progress.percentage).toBe(100);

      const stored = await getMission(env.DB, userId, missionId);
      expect(stored?.status).toBe("completed");
      expect(stored?.steps[0].status).toBe("completed");
      expect(stored?.steps[0].result.content).toBe(
        "Synthèse produite pour le test.",
      );
      expect(stored?.steps[0].result.verification.status).toBe("passed");

      const events = await listMissionStepEvents(env.DB, userId, missionId);
      expect(events.map((event) => event.event_type)).toEqual([
        "completed",
        "started",
      ]);

      const secondResponse = await handleMissionAdvanceRequest(
        new Request(`https://angus.test/api/v1/missions/${missionId}/advance`, {
          method: "POST",
          headers: { Authorization: "Bearer integration-test" },
        }),
        {
          ANGUS_FIREBASE_PROJECT_ID: "angus-55e6d",
          DB: env.DB as never,
        },
      );
      const secondResult = await secondResponse?.json();
      expect(secondResult.outcome).toBe("completed");
      expect(provider.generate).toHaveBeenCalledTimes(2);
      expect((await getMission(env.DB, userId, missionId))?.status).toBe("completed");
    } finally {
      await env.DB.prepare(
        "DELETE FROM mission_step_events WHERE user_id = ? AND mission_id = ?",
      ).bind(userId, missionId).run();
      await env.DB.prepare(
        "DELETE FROM missions WHERE id = ? AND user_id = ?",
      ).bind(missionId, userId).run();
    }
  });
});
