
import { env } from "cloudflare:test";
import {
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";
import type { Mission } from "../../../packages/contracts/src/index.js";
import { getMission, saveMission } from "./mission-store.js";
import {
  listMissionEvents,
  type MissionEventDatabase,
} from "./mission-event-store.js";
import { transitionMission, type MissionTransitionDatabase } from "./mission-transitions.js";
import { listMissionStepEvents } from "./mission-step-event-store.js";
import { transitionMissionStep } from "./mission-step-store.js";
import { executeMissionStepWithAI } from "./mission-step-ai-executor.js";

describe("ANGUS — Intégration réelle des missions avec D1", () => {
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
        status TEXT NOT NULL CHECK (
          status IN (
            'draft', 'planned', 'awaiting_approval', 'awaiting_input',
            'running', 'paused', 'completed',
            'failed', 'cancelled'
          )
        ),
        mission_data TEXT NOT NULL CHECK (json_valid(mission_data)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        completed_at TEXT
      )
    `).run();

    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS mission_events (
        id TEXT PRIMARY KEY NOT NULL,
        mission_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        project_id TEXT REFERENCES projects(id),
        actor_user_id TEXT NOT NULL,
        event_type TEXT NOT NULL CHECK (
          event_type IN ('paused', 'resumed', 'cancelled')
        ),
        from_status TEXT NOT NULL,
        to_status TEXT NOT NULL CHECK (
          to_status IN ('paused', 'planned', 'cancelled')
        ),
        created_at TEXT NOT NULL
      )
    `).run();

    await env.DB.prepare(`
      CREATE INDEX IF NOT EXISTS idx_mission_events_user_mission
      ON mission_events (user_id, mission_id, created_at DESC)
    `).run();

    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS mission_step_events (
        id TEXT PRIMARY KEY NOT NULL,
        mission_id TEXT NOT NULL,
        step_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        actor_user_id TEXT NOT NULL,
        event_type TEXT NOT NULL CHECK (
          event_type IN (
            'started', 'completed', 'failed', 'approved',
            'input_requested', 'input_provided'
          )
        ),
        from_status TEXT NOT NULL,
        to_status TEXT NOT NULL CHECK (
          to_status IN (
            'pending', 'ready', 'running', 'completed', 'failed', 'needs_input'
          )
        ),
        created_at TEXT NOT NULL
      )
    `).run();

    await env.DB.prepare(`
      CREATE INDEX IF NOT EXISTS idx_mission_step_events_user_mission
      ON mission_step_events (user_id, mission_id, created_at DESC)
    `).run();

    await env.DB.prepare(`
      CREATE INDEX IF NOT EXISTS idx_mission_step_events_step
      ON mission_step_events (mission_id, step_id, created_at DESC)
    `).run();
  });

  it("persiste une mission en attente de précisions dans D1", async () => {
    const suffix = crypto.randomUUID();
    const userId = `d1-input-user-${suffix}`;
    const missionId = `d1-input-mission-${suffix}`;
    const stepId = `d1-input-step-${suffix}`;

    const mission: Mission = {
      id: missionId,
      userId,
      title: "Attente de précisions",
      objective: "Vérifier le statut awaiting_input.",
      status: "running",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      steps: [
        {
          id: stepId,
          missionId,
          title: "Préciser la demande",
          description: "Demander les informations manquantes.",
          status: "running",
          skillIds: [],
          toolIds: [],
          requiredPermissions: ["prepare"],
          dependsOn: [],
        },
      ],
    };

    try {
      await saveMission(env.DB, userId, mission);
      const transition = await transitionMissionStep(env.DB, {
        missionId,
        stepId,
        userId,
        transition: "request_input",
        questions: ["Quelle période souhaitez-vous ?"],
      });

      expect(transition).toEqual({
        status: "updated",
        stepStatus: "needs_input",
      });

      const stored = await getMission(env.DB, userId, missionId);
      expect(stored?.status).toBe("awaiting_input");
      expect(stored?.steps[0].status).toBe("needs_input");
    } finally {
      await env.DB.prepare(
        "DELETE FROM mission_step_events WHERE user_id = ? AND mission_id = ?"
      ).bind(userId, missionId).run();
      await env.DB.prepare(
        "DELETE FROM missions WHERE id = ? AND user_id = ?"
      ).bind(missionId, userId).run();
    }
  });

  it("persiste une mission, applique les dépendances et conserve son historique", async () => {
    const suffix = crypto.randomUUID();
    const userId = `d1-test-user-${suffix}`;
    const missionId = `d1-test-mission-${suffix}`;
    const firstStepId = `d1-step-one-${suffix}`;
    const secondStepId = `d1-step-two-${suffix}`;

    const mission: Mission = {
      id: missionId,
      userId,
      title: "Validation D1",
      objective: "Vérifier le stockage et les transitions réelles.",
      status: "planned",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      steps: [
        {
          id: firstStepId,
          missionId,
          title: "Première étape",
          description: "Étape indépendante.",
          status: "ready",
          skillIds: [],
          toolIds: [],
          requiredPermissions: ["prepare"],
          dependsOn: [],
        },
        {
          id: secondStepId,
          missionId,
          title: "Deuxième étape",
          description: "Dépend de la première.",
          status: "ready",
          skillIds: [],
          toolIds: [],
          requiredPermissions: ["prepare"],
          dependsOn: [firstStepId],
        },
      ],
    };

    try {
      await saveMission(env.DB, userId, mission);

      const stored = await getMission(env.DB, userId, missionId);
      expect(stored).toEqual(mission);

      const blocked = await transitionMissionStep(env.DB, {
        missionId,
        stepId: secondStepId,
        userId,
        transition: "start",
      });
      expect(blocked.status).toBe("dependency_not_completed");

      const startedFirst = await transitionMissionStep(env.DB, {
        missionId,
        stepId: firstStepId,
        userId,
        transition: "start",
      });
      expect(startedFirst).toEqual({
        status: "updated",
        stepStatus: "running",
      });

      const completedFirst = await transitionMissionStep(env.DB, {
        missionId,
        stepId: firstStepId,
        userId,
        transition: "complete",
        result: { summary: "Première étape terminée." },
      });
      expect(completedFirst).toEqual({
        status: "updated",
        stepStatus: "completed",
      });

      const afterFirst = await getMission(env.DB, userId, missionId);
      expect(afterFirst?.steps[1].status).toBe("ready");
      expect(afterFirst?.status).toBe("running");

      const startedSecond = await transitionMissionStep(env.DB, {
        missionId,
        stepId: secondStepId,
        userId,
        transition: "start",
      });
      expect(startedSecond.status).toBe("updated");

      const completedSecond = await transitionMissionStep(env.DB, {
        missionId,
        stepId: secondStepId,
        userId,
        transition: "complete",
        result: { summary: "Deuxième étape terminée." },
      });
      expect(completedSecond.status).toBe("updated");

      const finalMission = await getMission(env.DB, userId, missionId);
      expect(finalMission?.status).toBe("completed");
      expect(
        finalMission?.steps.every((step) => step.status === "completed")
      ).toBe(true);

      const events = await listMissionStepEvents(
        env.DB,
        userId,
        missionId
      );

      expect(events).toHaveLength(4);
      expect(events.map((event) => event.event_type)).toEqual([
        "completed",
        "started",
        "completed",
        "started",
      ]);
      expect(events.every((event) => event.user_id === userId)).toBe(true);
    } finally {
      await env.DB.prepare(
        "DELETE FROM mission_step_events WHERE user_id = ? AND mission_id = ?"
      ).bind(userId, missionId).run();

      await env.DB.prepare(
        "DELETE FROM missions WHERE id = ? AND user_id = ?"
      ).bind(missionId, userId).run();
    }
  });

  it("exécute deux étapes successives avec le vrai stockage D1", async () => {
    const suffix = crypto.randomUUID();
    const userId = `d1-executor-user-${suffix}`;
    const missionId = `d1-executor-mission-${suffix}`;
    const firstStepId = `d1-executor-step-one-${suffix}`;
    const secondStepId = `d1-executor-step-two-${suffix}`;

    const mission: Mission = {
      id: missionId,
      userId,
      title: "Test orchestration D1",
      objective: "Exécuter deux étapes dépendantes.",
      status: "planned",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      steps: [
        {
          id: firstStepId,
          missionId,
          title: "Analyser",
          description: "Effectuer la première analyse.",
          status: "ready",
          skillIds: [],
          toolIds: [],
          requiredPermissions: ["prepare"],
          dependsOn: [],
        },
        {
          id: secondStepId,
          missionId,
          title: "Synthétiser",
          description: "Utiliser le résultat de l'analyse.",
          status: "pending",
          skillIds: [],
          toolIds: [],
          requiredPermissions: ["prepare"],
          dependsOn: [firstStepId],
        },
      ],
    };

    const requests: string[] = [];

    const provider = {
      id: "test-provider",
      model: "test-model",
      generate: async ({ message }: { message: string }) => {
        requests.push(message);

        return message.includes("Synthétiser")
          ? "Synthèse finale vérifiée."
          : "Analyse initiale vérifiée.";
      },
    };

    try {
      await saveMission(env.DB, userId, mission);

      const firstExecution = await executeMissionStepWithAI(
        env.DB,
        {
          missionId,
          stepId: firstStepId,
          userId,
          permissions: ["read", "prepare"],
          preparationOnly: true,
        },
        provider
      );

      expect(firstExecution.status).toBe("completed");

      const afterFirst = await getMission(
        env.DB,
        userId,
        missionId
      );

      expect(afterFirst?.steps[0].status).toBe("completed");
      expect(afterFirst?.steps[1].status).toBe("ready");

      const secondExecution = await executeMissionStepWithAI(
        env.DB,
        {
          missionId,
          stepId: secondStepId,
          userId,
          permissions: ["read", "prepare"],
          preparationOnly: true,
        },
        provider
      );

      expect(secondExecution.status).toBe("completed");

      const finalMission = await getMission(
        env.DB,
        userId,
        missionId
      );

      expect(finalMission?.status).toBe("completed");
      expect(finalMission?.steps.every(
        (step) => step.status === "completed"
      )).toBe(true);

      expect(requests).toHaveLength(2);
      expect(requests[1]).toContain(
        "Analyse initiale vérifiée."
      );

      const events = await listMissionStepEvents(
        env.DB,
        userId,
        missionId
      );

      expect(events).toHaveLength(4);
      expect(events.every(
        (event) => event.user_id === userId
      )).toBe(true);
    } finally {
      await env.DB.prepare(
        "DELETE FROM mission_step_events WHERE user_id = ? AND mission_id = ?"
      ).bind(userId, missionId).run();

      await env.DB.prepare(
        "DELETE FROM missions WHERE id = ? AND user_id = ?"
      ).bind(missionId, userId).run();
    }
  });
  it("empêche la double exécution IA simultanée d'une étape dans D1", async () => {
    const suffix = crypto.randomUUID();
    const userId = `d1-ai-concurrency-user-${suffix}`;
    const missionId = `d1-ai-concurrency-mission-${suffix}`;
    const stepId = `d1-ai-concurrency-step-${suffix}`;

    const mission: Mission = {
      id: missionId,
      userId,
      title: "Test double exécution IA",
      objective: "Empêcher deux exécutions simultanées.",
      status: "planned",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      steps: [
        {
          id: stepId,
          missionId,
          title: "Analyse unique",
          description: "Cette étape ne doit être exécutée qu'une fois.",
          status: "ready",
          skillIds: [],
          toolIds: [],
          requiredPermissions: ["prepare"],
          dependsOn: [],
        },
      ],
    };

    let providerCalls = 0;

    const provider = {
      id: "test-provider",
      model: "test-model",
      generate: async () => {
        providerCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return "Résultat unique.";
      },
    };

    try {
      await saveMission(env.DB, userId, mission);

      const execute = () =>
        executeMissionStepWithAI(
          env.DB,
          {
            missionId,
            stepId,
            userId,
            permissions: ["read", "prepare"],
            preparationOnly: true,
          },
          provider
        );

      const results = await Promise.all([
        execute(),
        execute(),
      ]);

      expect(
        results.filter((result) => result.status === "completed")
      ).toHaveLength(1);

      expect(
        results.filter((result) => result.status === "not_ready")
      ).toHaveLength(1);

      expect(providerCalls).toBe(1);

      const stored = await getMission(
        env.DB,
        userId,
        missionId
      );

      expect(stored?.steps[0].status).toBe("completed");

      const events = await listMissionStepEvents(
        env.DB,
        userId,
        missionId
      );

      expect(events).toHaveLength(2);
      expect(events.map((event) => event.event_type)).toEqual([
        "completed",
        "started",
      ]);
    } finally {
      await env.DB.prepare(
        "DELETE FROM mission_step_events WHERE user_id = ? AND mission_id = ?"
      ).bind(userId, missionId).run();

      await env.DB.prepare(
        "DELETE FROM missions WHERE id = ? AND user_id = ?"
      ).bind(userId, missionId).run();
    }
  });
  it("empêche le démarrage simultané deux fois de la même étape dans D1", async () => {
    const suffix = crypto.randomUUID();
    const userId = `d1-concurrency-user-${suffix}`;
    const missionId = `d1-concurrency-mission-${suffix}`;
    const stepId = `d1-concurrency-step-${suffix}`;

    const mission: Mission = {
      id: missionId,
      userId,
      title: "Test concurrence D1",
      objective: "Empêcher le double démarrage d'une étape.",
      status: "planned",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      steps: [
        {
          id: stepId,
          missionId,
          title: "Étape simultanée",
          description: "Tester deux demandes concurrentes.",
          status: "ready",
          skillIds: [],
          toolIds: [],
          requiredPermissions: ["prepare"],
          dependsOn: [],
        },
      ],
    };

    try {
      await saveMission(env.DB, userId, mission);

      const results = await Promise.all([
        transitionMissionStep(env.DB, {
          missionId,
          stepId,
          userId,
          transition: "start",
        }),
        transitionMissionStep(env.DB, {
          missionId,
          stepId,
          userId,
          transition: "start",
        }),
      ]);

      expect(
        results.filter((result) => result.status === "updated")
      ).toHaveLength(1);

      expect(
        results.filter(
          (result) => result.status === "not_found_or_conflict"
        )
      ).toHaveLength(1);

      const stored = await getMission(env.DB, userId, missionId);

      expect(stored?.steps[0].status).toBe("running");

      const events = await listMissionStepEvents(
        env.DB,
        userId,
        missionId
      );

      expect(events).toHaveLength(1);
      expect(events[0].event_type).toBe("started");
    } finally {
      await env.DB.prepare(
        "DELETE FROM mission_step_events WHERE user_id = ? AND mission_id = ?"
      ).bind(userId, missionId).run();

      await env.DB.prepare(
        "DELETE FROM missions WHERE id = ? AND user_id = ?"
      ).bind(missionId, userId).run();
    }
  });
  it("persiste pause, reprise, annulation et historique dans D1", async () => {
    const suffix = crypto.randomUUID();
    const userId = `d1-lifecycle-user-${suffix}`;
    const missionId = `d1-lifecycle-mission-${suffix}`;

    const database = env.DB as unknown as
      MissionTransitionDatabase & MissionEventDatabase;

    const mission: Mission = {
      id: missionId,
      userId,
      title: "Cycle de vie D1",
      objective: "Vérifier les transitions réelles.",
      status: "planned",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      steps: [],
    };

    try {
      await saveMission(env.DB, userId, mission);

      const paused = await transitionMission(
        database,
        {
          missionId,
          userId,
          transition: "pause",
          expectedStatus: "planned",
        },
        new Date("2026-12-18T06:00:00.000Z")
      );

      expect(paused).toEqual({
        status: "updated",
        toStatus: "paused",
      });

      expect(
        (await getMission(env.DB, userId, missionId))?.status
      ).toBe("paused");

      const resumed = await transitionMission(
        database,
        {
          missionId,
          userId,
          transition: "resume",
          expectedStatus: "paused",
        },
        new Date("2026-12-18T06:00:01.000Z")
      );

      expect(resumed).toEqual({
        status: "updated",
        toStatus: "planned",
      });

      const cancelled = await transitionMission(
        database,
        {
          missionId,
          userId,
          transition: "cancel",
          expectedStatus: "planned",
        },
        new Date("2026-12-18T06:00:02.000Z")
      );

      expect(cancelled).toEqual({
        status: "updated",
        toStatus: "cancelled",
      });

      expect(
        (await getMission(env.DB, userId, missionId))?.status
      ).toBe("cancelled");

      const history = await listMissionEvents(
        database,
        userId,
        missionId
      );

      expect(history).toHaveLength(3);
      expect(history.map((event) => event.event_type)).toEqual([
        "cancelled",
        "resumed",
        "paused",
      ]);

      expect(
        history.every((event) => event.actor_user_id === userId)
      ).toBe(true);

      const otherUserHistory = await listMissionEvents(
        database,
        `other-${suffix}`,
        missionId
      );

      expect(otherUserHistory).toEqual([]);

      const conflict = await transitionMission(database, {
        missionId,
        userId,
        transition: "pause",
        expectedStatus: "planned",
      });

      expect(conflict).toEqual({
        status: "not_found_or_conflict",
      });
    } finally {
      await env.DB.prepare(
        "DELETE FROM mission_events WHERE user_id = ? AND mission_id = ?"
      ).bind(userId, missionId).run();

      await env.DB.prepare(
        "DELETE FROM missions WHERE id = ? AND user_id = ?"
      ).bind(missionId, userId).run();
    }
  });
});
