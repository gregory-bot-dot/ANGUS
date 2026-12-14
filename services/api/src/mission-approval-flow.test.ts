
import { describe, expect, it } from "vitest";
import {
  createActionApproval,
  decideActionApproval,
  type ApprovalDatabase,
} from "./action-approvals.js";
import { executeApprovedAction } from "./action-execution.js";
import { ActionHandlerRegistry } from "./action-handler-registry.js";
import { registerMissionActionHandlers } from "./mission-action-handlers.js";
import type { MissionTransitionDatabase } from "./mission-transitions.js";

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
  status: string;
  mission_data: string;
  updated_at: string;
}

interface MissionEventRow {
  id: string;
  mission_id: string;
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
}

class FakeD1Database {
  approvals = new Map<string, ApprovalRow>();
  missions = new Map<string, MissionRow>();
  events: MissionEventRow[] = [];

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
      const timestamp = String(values[values.length - 1]);

      const matchesTool =
        !query.includes("tool_id = ?") ||
        approval?.tool_id === String(values[2]);

      const matchesHash =
        !query.includes("payload_hash = ?") ||
        approval?.payload_hash ===
          String(values[query.includes("tool_id = ?") ? 3 : 2]);

      const expectedStatus = query.includes("status = 'pending'")
        ? "pending"
        : "approved";

      if (
        approval &&
        approval.user_id === userId &&
        approval.status === expectedStatus &&
        approval.expires_at <= timestamp &&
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

      if (!approval || approval.user_id !== String(values[1])) {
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

  async batch(statements: FakeD1Statement[]): Promise<any[]> {
    const results: any[] = [];

    for (const statement of statements) {
      const { query, values } = statement;

      if (query.includes("UPDATE missions")) {
        const mission = this.missions.get(String(values[4]));

        if (
          mission &&
          mission.user_id === String(values[5]) &&
          mission.status === String(values[6])
        ) {
          mission.status = String(values[0]);
          mission.updated_at = String(values[3]);

          const data = JSON.parse(mission.mission_data);
          data.status = String(values[1]);
          data.updatedAt = String(values[2]);
          mission.mission_data = JSON.stringify(data);

          this.lastChanges = 1;
        } else {
          this.lastChanges = 0;
        }

        results.push({ meta: { changes: this.lastChanges } });
        continue;
      }

      if (query.includes("INSERT INTO mission_events")) {
        if (this.lastChanges === 1) {
          this.events.push({
            id: String(values[0]),
            mission_id: String(values[1]),
            user_id: String(values[2]),
            actor_user_id: String(values[3]),
            event_type: String(values[4]),
            from_status: String(values[5]),
            to_status: String(values[6]),
            created_at: String(values[7]),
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

describe("ANGUS — Parcours complet d'approbation des missions", () => {
  it.each([
    ["mission.pause", "planned", "paused", "paused"],
    ["mission.resume", "paused", "planned", "resumed"],
    ["mission.cancel", "planned", "cancelled", "cancelled"],
  ] as const)(
    "approuve et exécute %s jusqu'à son inscription dans D1",
    async (toolId, initialStatus, finalStatus, eventType) => {
      const database = new FakeD1Database();

      const userId = "user-verified";
      const missionId = `mission-${toolId}`;

      const initialMissionData = {
        id: missionId,
        userId,
        title: "Mission de test",
        objective: "Vérifier le cycle de vie",
        status: initialStatus,
        steps: [],
        createdAt: "2026-12-13T10:00:00.000Z",
        updatedAt: "2026-12-13T10:00:00.000Z",
      };

      database.missions.set(missionId, {
        id: missionId,
        user_id: userId,
        status: initialStatus,
        mission_data: JSON.stringify(initialMissionData),
        updated_at: initialMissionData.updatedAt,
      });

      const expectedStatus = initialStatus;
      const payload = {
        missionId,
        expectedStatus,
      };

      // 1. Création de la demande d'approbation.
      const now = new Date();

      const approval = await createActionApproval(
        database as unknown as ApprovalDatabase,
        {
          userId,
          toolId,
          payload,
        },
        now
      );

      expect(approval.status).toBe("pending");
      expect(database.approvals.get(approval.approvalId)?.status)
        .toBe("pending");

      // 2. Décision explicite de l'utilisateur.
      const decision = await decideActionApproval(
        database as unknown as ApprovalDatabase,
        {
          approvalId: approval.approvalId,
          userId,
          decision: "approved",
        },
        now
      );

      expect(decision).toEqual({
        success: true,
        status: "approved",
      });

      // 3. Enregistrement des vrais gestionnaires de mission.
      const registry = new ActionHandlerRegistry();

      registerMissionActionHandlers(
        registry,
        database as unknown as MissionTransitionDatabase
      );

      expect(registry.has(toolId)).toBe(true);

      // 4. Exécution à partir de l'approbation stockée dans D1.
      const execution = await executeApprovedAction(
        database as unknown as ApprovalDatabase,
        registry,
        {
          approvalId: approval.approvalId,
          userId,
          permissions: ["read", "modify"],
        }
      );

      expect(execution).toMatchObject({
        success: true,
        status: "executed",
        result: {
          status: "updated",
          missionId,
          toStatus: finalStatus,
        },
      });

      // 5. Vérification de l'état réellement stocké.
      const updatedMission = database.missions.get(missionId);

      expect(updatedMission?.status).toBe(finalStatus);

      const storedMissionData = JSON.parse(
        updatedMission!.mission_data
      );

      expect(storedMissionData.status).toBe(finalStatus);

      // 6. Vérification de l'événement d'historique.
      expect(database.events).toHaveLength(1);
      expect(database.events[0]).toMatchObject({
        mission_id: missionId,
        user_id: userId,
        actor_user_id: userId,
        event_type: eventType,
        from_status: initialStatus,
        to_status: finalStatus,
      });

      // 7. L'approbation doit être consommée.
      expect(database.approvals.get(approval.approvalId)?.status)
        .toBe("consumed");

      // 8. Une seconde exécution ne doit rien modifier.
      const secondExecution = await executeApprovedAction(
        database as unknown as ApprovalDatabase,
        registry,
        {
          approvalId: approval.approvalId,
          userId,
          permissions: ["read", "modify"],
        }
      );

      expect(secondExecution).toEqual({
        success: false,
        reason: "not_available",
      });

      expect(database.events).toHaveLength(1);
      expect(database.missions.get(missionId)?.status).toBe(finalStatus);
    }
  );
});
