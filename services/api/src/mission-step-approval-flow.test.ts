
import { describe, expect, it } from "vitest";
import {
  createActionApproval,
  decideActionApproval,
  type ApprovalDatabase,
} from "./action-approvals.js";
import { executeApprovedAction } from "./action-execution.js";
import { ActionHandlerRegistry } from "./action-handler-registry.js";
import {
  registerMissionStepActionHandlers,
} from "./mission-step-action-handlers.js";
import type {
  MissionStepDatabase,
} from "./mission-step-store.js";

interface ApprovalRow {
  approval_id: string;
  user_id: string;
  tool_id: string;
  action_payload: string;
  payload_hash: string;
  status: string;
  expires_at: string;
  approved_at: string | null;
  consumed_at: string | null;
  retry_count: number;
}

interface MissionRow {
  id: string;
  user_id: string;
  mission_data: string;
  updated_at: string;
}

interface StepEventRow {
  id: string;
  mission_id: string;
  step_id: string;
  user_id: string;
  actor_user_id: string;
  event_type: string;
  from_status: string;
  to_status: string;
  created_at: string;
}

class FakeD1Statement {
  values: unknown[] = [];

  constructor(
    private readonly database: FakeD1Database,
    readonly query: string
  ) {}

  bind(...values: unknown[]): this {
    this.values = values;
    return this;
  }

  async run(): Promise<{ meta: { changes: number } }> {
    return this.database.run(this.query, this.values);
  }

  async first<T>(): Promise<T | null> {
    return this.database.first<T>(this.query, this.values);
  }

  async all<T>(): Promise<{ results?: T[] }> {
    return this.database.all<T>(this.query, this.values);
  }
}

class FakeD1Database {
  approvals = new Map<string, ApprovalRow>();
  missions = new Map<string, MissionRow>();
  stepEvents: StepEventRow[] = [];

  private lastChanges = 0;

  prepare(query: string): FakeD1Statement {
    return new FakeD1Statement(this, query);
  }

  async run(
    query: string,
    values: unknown[]
  ): Promise<{ meta: { changes: number } }> {
    if (query.includes("INSERT INTO action_approvals")) {
      const row: ApprovalRow = {
        approval_id: String(values[0]),
        user_id: String(values[1]),
        tool_id: String(values[2]),
        action_payload: String(values[3]),
        payload_hash: String(values[4]),
        status: "pending",
        expires_at: String(values[6]),
        approved_at: null,
        consumed_at: null,
        retry_count: 0,
      };

      this.approvals.set(row.approval_id, row);

      return { meta: { changes: 1 } };
    }

    if (
      query.includes("UPDATE action_approvals") &&
      query.includes("SET status = 'expired'")
    ) {
      const approval = this.approvals.get(String(values[0]));
      const userId = String(values[1]);
      const hasTool = query.includes("tool_id = ?");
      const expectedStatus = query.includes("status = 'pending'")
        ? "pending"
        : "approved";

      const matchesTool =
        !hasTool ||
        approval?.tool_id === String(values[2]);

      const matchesHash =
        !query.includes("payload_hash = ?") ||
        approval?.payload_hash ===
          String(values[hasTool ? 3 : 2]);

      if (
        approval &&
        approval.user_id === userId &&
        approval.status === expectedStatus &&
        approval.expires_at <= String(values[values.length - 1]) &&
        matchesTool &&
        matchesHash
      ) {
        approval.status = "expired";
        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    if (
      query.includes("UPDATE action_approvals") &&
      query.includes("SET status = 'approved'")
    ) {
      const approval = this.approvals.get(String(values[1]));

      if (
        approval &&
        approval.user_id === String(values[2]) &&
        approval.status === "pending" &&
        approval.expires_at > String(values[3])
      ) {
        approval.status = "approved";
        approval.approved_at = String(values[0]);

        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    if (
      query.includes("UPDATE action_approvals") &&
      query.includes("approved_at = CASE")
    ) {
      const approval = this.approvals.get(String(values[3]));

      if (
        approval &&
        approval.user_id === String(values[4]) &&
        approval.status === "pending" &&
        approval.expires_at > String(values[5])
      ) {
        approval.status = String(values[0]);
        approval.approved_at =
          values[0] === "approved" ? String(values[2]) : null;

        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    if (
      query.includes("UPDATE action_approvals") &&
      query.includes("SET status = 'consumed'")
    ) {
      const approval = this.approvals.get(String(values[1]));

      if (
        approval &&
        approval.user_id === String(values[2]) &&
        approval.tool_id === String(values[3]) &&
        approval.payload_hash === String(values[4]) &&
        approval.status === "approved" &&
        approval.expires_at > String(values[5])
      ) {
        approval.status = "consumed";
        approval.consumed_at = String(values[0]);

        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    throw new Error(`Requête D1 non simulée : ${query}`);
  }

  async first<T>(
    query: string,
    values: unknown[]
  ): Promise<T | null> {
    if (query.includes("FROM action_approvals")) {
      const approval = this.approvals.get(String(values[0]));

      if (
        !approval ||
        approval.user_id !== String(values[1])
      ) {
        return null;
      }

      return {
        tool_id: approval.tool_id,
        action_payload: approval.action_payload,
        status: approval.status,
        retry_count: approval.retry_count,
        payload_hash: approval.payload_hash,
        expires_at: approval.expires_at,
      } as T;
    }

    throw new Error(`Lecture D1 non simulée : ${query}`);
  }

  async all<T>(
    query: string,
    values: unknown[]
  ): Promise<{ results?: T[] }> {
    if (query.includes("SELECT mission_data")) {
      const mission = this.missions.get(String(values[0]));

      if (
        !mission ||
        mission.user_id !== String(values[1])
      ) {
        return { results: [] };
      }

      return {
        results: [
          { mission_data: mission.mission_data } as T,
        ],
      };
    }

    throw new Error(`Lecture D1 non simulée : ${query}`);
  }

  async batch(
    statements: FakeD1Statement[]
  ): Promise<any[]> {
    const results: any[] = [];

    for (const statement of statements) {
      const { query, values } = statement;

      if (query.includes("UPDATE missions")) {
                const [
          newMissionData,
          newStatus,
          updatedAt,
          completedAt,
          missionId,
          userId,
          expectedData,
        ] = values;

        const mission = this.missions.get(String(missionId));

        if (
          mission &&
          mission.user_id === String(userId) &&
          mission.mission_data === String(expectedData)
        ) {
          mission.mission_data = String(newMissionData);
          mission.updated_at = String(updatedAt);
          mission.status = String(newStatus);
mission.completed_at =
  completedAt == null ? null : String(completedAt);
          this.lastChanges = 1;
        } else {
          this.lastChanges = 0;
        }

        results.push({
          meta: { changes: this.lastChanges },
        });

        continue;
      }

      if (query.includes("INSERT INTO mission_step_events")) {
        if (this.lastChanges === 1) {
          this.stepEvents.push({
            id: String(values[0]),
            mission_id: String(values[1]),
            step_id: String(values[2]),
            user_id: String(values[3]),
            actor_user_id: String(values[4]),
            event_type: String(values[5]),
            from_status: String(values[6]),
            to_status: String(values[7]),
            created_at: String(values[8]),
          });

          results.push({ meta: { changes: 1 } });
        } else {
          results.push({ meta: { changes: 0 } });
        }

        continue;
      }

      throw new Error(`Requête batch D1 non simulée : ${query}`);
    }

    return results;
  }
}

describe("ANGUS — Approbation et exécution des étapes", () => {
  it(
    "approuve, démarre, termine et protège une étape contre une seconde exécution",
    async () => {
      const database = new FakeD1Database();

      const userId = "user-verified";
      const missionId = "mission-step-001";
      const stepId = "step-001";

      const now = new Date();

      const initialMission = {
        id: missionId,
        userId,
        title: "Mission de test",
        objective: "Tester le parcours complet d'une étape",
        status: "planned",
        steps: [
          {
            id: stepId,
            missionId,
            title: "Première étape",
            description: "Vérifier le circuit d'approbation",
            status: "ready",
            skillIds: [],
            toolIds: [],
            requiredPermissions: ["modify"],
            dependsOn: [],
          },
        ],
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };

      database.missions.set(missionId, {
        id: missionId,
        user_id: userId,
        mission_data: JSON.stringify(initialMission),
        updated_at: now.toISOString(),
      });

      const registry = new ActionHandlerRegistry();

      registerMissionStepActionHandlers(
        registry,
        database as unknown as MissionStepDatabase
      );

      expect(registry.has("mission.step.start")).toBe(true);
      expect(registry.has("mission.step.complete")).toBe(true);

      const executeApprovedStepAction = async (
        toolId: string,
        payload: { [key: string]: any }
      ) => {
        const approval = await createActionApproval(
          database as unknown as ApprovalDatabase,
          {
            userId,
            toolId,
            payload,
          },
          new Date()
        );

        expect(
          database.approvals.get(approval.approvalId)?.status
        ).toBe("pending");

        const decision = await decideActionApproval(
          database as unknown as ApprovalDatabase,
          {
            approvalId: approval.approvalId,
            userId,
            decision: "approved",
          }
        );

        expect(decision).toEqual({
          success: true,
          status: "approved",
        });

        const execution = await executeApprovedAction(
          database as unknown as ApprovalDatabase,
          registry,
          {
            approvalId: approval.approvalId,
            userId,
            permissions: ["read", "modify"],
          }
        );

        return {
          approval,
          execution,
        };
      };

      // 1. Approbation et démarrage de l'étape.
      const start = await executeApprovedStepAction(
        "mission.step.start",
        {
          missionId,
          stepId,
        }
      );

      expect(start.execution).toMatchObject({
        success: true,
        status: "executed",
        result: {
          status: "updated",
          missionId,
          stepId,
          stepStatus: "running",
        },
      });

      const runningMission = JSON.parse(
        database.missions.get(missionId)!.mission_data
      );

      expect(runningMission.steps[0].status).toBe("running");

      expect(database.stepEvents).toHaveLength(1);
      expect(database.stepEvents[0]).toMatchObject({
        mission_id: missionId,
        step_id: stepId,
        user_id: userId,
        actor_user_id: userId,
        event_type: "started",
        from_status: "ready",
        to_status: "running",
      });

      // 2. Approbation et fin de l'étape.
      const stepResult = {
        summary: "Étape terminée avec succès",
      };

      const complete = await executeApprovedStepAction(
        "mission.step.complete",
        {
          missionId,
          stepId,
          result: stepResult,
        }
      );

      expect(complete.execution).toMatchObject({
        success: true,
        status: "executed",
        result: {
          status: "updated",
          missionId,
          stepId,
          stepStatus: "completed",
        },
      });

      const completedMission = JSON.parse(
        database.missions.get(missionId)!.mission_data
      );

      expect(completedMission.steps[0].status).toBe("completed");
      expect(completedMission.steps[0].result).toEqual(stepResult);

      // 3. Vérification des deux événements d'historique.
      expect(database.stepEvents).toHaveLength(2);

      expect(database.stepEvents[0]).toMatchObject({
        event_type: "started",
        from_status: "ready",
        to_status: "running",
      });

      expect(database.stepEvents[1]).toMatchObject({
        event_type: "completed",
        from_status: "running",
        to_status: "completed",
      });

      // 4. Les deux approbations sont consommées.
      expect(
        database.approvals.get(start.approval.approvalId)?.status
      ).toBe("consumed");

      expect(
        database.approvals.get(complete.approval.approvalId)?.status
      ).toBe("consumed");

      // 5. Une seconde exécution de la même approbation est refusée.
      const secondExecution = await executeApprovedAction(
        database as unknown as ApprovalDatabase,
        registry,
        {
          approvalId: complete.approval.approvalId,
          userId,
          permissions: ["read", "modify"],
        }
      );

      expect(secondExecution).toEqual({
        success: false,
        reason: "not_available",
      });

      expect(database.stepEvents).toHaveLength(2);

      const finalMission = JSON.parse(
        database.missions.get(missionId)!.mission_data
      );

      expect(finalMission.steps[0].status).toBe("completed");
    }
  );
});
