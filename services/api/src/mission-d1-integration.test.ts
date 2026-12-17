
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import type { Mission } from "../../../packages/contracts/src/index.js";
import { getMission, saveMission } from "./mission-store.js";
import { listMissionStepEvents } from "./mission-step-event-store.js";
import { transitionMissionStep } from "./mission-step-store.js";

describe("ANGUS — Intégration réelle des missions avec D1", () => {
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
          status: "pending",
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
      )
        .bind(userId, missionId)
        .run();

      await env.DB.prepare(
        "DELETE FROM missions WHERE id = ? AND user_id = ?"
      )
        .bind(missionId, userId)
        .run();
    }
  });
});
