
import { describe, expect, it, vi } from "vitest";
import {
  createActionApproval,
  decideActionApproval,
  type ApprovalDatabase,
} from "./action-approvals.js";
import { executeApprovedAction } from "./action-execution.js";
import { ActionHandlerRegistry } from "./action-handler-registry.js";
import {
  registerMissionStepAIActionHandler,
} from "./mission-step-ai-action-handler.js";
import type { MissionStepAIExecutionDatabase } from "./mission-step-ai-executor.js";
import type { AIProvider } from "./providers/types.js";

type Row = Record<string, unknown>;

class FakeStatement {
  values: unknown[] = [];

  constructor(
    private db: FakeDatabase,
    readonly query: string
  ) {}

  bind(...values: unknown[]): this {
    this.values = values;
    return this;
  }

  run() {
    return this.db.run(this.query, this.values);
  }

  first<T>() {
    return this.db.first<T>(this.query, this.values);
  }

  all<T>() {
    return this.db.all<T>(this.query, this.values);
  }
}

class FakeDatabase {
  approvals = new Map<string, Row>();
  missions = new Map<string, Row>();
  events: Row[] = [];
  private lastChanges = 0;

  prepare(query: string) {
    return new FakeStatement(this, query);
  }

  async run(query: string, values: unknown[]) {
    if (query.includes("INSERT INTO action_approvals")) {
      this.approvals.set(String(values[0]), {
        approval_id: values[0],
        user_id: values[1],
        tool_id: values[2],
        action_payload: values[3],
        payload_hash: values[4],
        status: "pending",
        retry_count: 0,
        expires_at: values[6],
        consumed_at: null,
      });

      return { meta: { changes: 1 } };
    }

    if (
      query.includes("UPDATE action_approvals") &&
      query.includes("SET status = 'expired'")
    ) {
      const row = this.approvals.get(String(values[0]));
      const expected = query.includes("status = 'pending'")
        ? "pending"
        : "approved";

      const hasTool = query.includes("tool_id = ?");
      const hashIndex = hasTool ? 3 : 2;

      const matches =
        row &&
        row.user_id === values[1] &&
        row.status === expected &&
        row.expires_at <= values[values.length - 1] &&
        (!hasTool || row.tool_id === values[2]) &&
        (
          !query.includes("payload_hash = ?") ||
          row.payload_hash === values[hashIndex]
        );

      if (matches) {
        row.status = "expired";
        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    if (
      query.includes("UPDATE action_approvals") &&
      query.includes("approved_at = CASE")
    ) {
      const row = this.approvals.get(String(values[3]));

      if (
        row &&
        row.user_id === values[4] &&
        row.status === "pending" &&
        row.expires_at > values[5]
      ) {
        row.status = values[0];
        row.approved_at =
          values[0] === "approved" ? values[2] : null;

        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    if (
      query.includes("UPDATE action_approvals") &&
      query.includes("SET status = 'consumed'")
    ) {
      const row = this.approvals.get(String(values[1]));

      if (
        row &&
        row.user_id === values[2] &&
        row.tool_id === values[3] &&
        row.payload_hash === values[4] &&
        row.status === "approved" &&
        row.expires_at > values[5]
      ) {
        row.status = "consumed";
        row.consumed_at = values[0];

        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    if (
      query.includes("UPDATE action_approvals") &&
      query.includes("SET retry_count = 1")
    ) {
      const row = this.approvals.get(String(values[0]));

      const matches =
        row &&
        row.user_id === values[1] &&
        row.tool_id === values[2] &&
        row.payload_hash === values[3] &&
        row.status === "consumed" &&
        row.retry_count === 0 &&
        row.expires_at > values[4];

      if (matches) {
        row.retry_count = 1;
        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    throw new Error("SQL non simulé : " + query);
  }

  async first<T>(
    query: string,
    values: unknown[]
  ): Promise<T | null> {
    if (query.includes("FROM action_approvals")) {
      const row = this.approvals.get(String(values[0]));

      if (!row || row.user_id !== values[1]) {
        return null;
      }

      return {
        tool_id: row.tool_id,
        action_payload: row.action_payload,
        status: row.status,
        retry_count: row.retry_count,
        payload_hash: row.payload_hash,
        expires_at: row.expires_at,
      } as T;
    }

    if (query.includes("FROM missions")) {
      const row = this.missions.get(String(values[0]));

      if (!row || row.user_id !== values[1]) {
        return null;
      }

      return {
        mission_data: row.mission_data,
      } as T;
    }

    throw new Error("SELECT first non simulé : " + query);
  }

  async all<T>(
    query: string,
    values: unknown[]
  ): Promise<{ results?: T[] }> {
    if (query.includes("SELECT mission_data")) {
      const row = this.missions.get(String(values[0]));

      if (!row || row.user_id !== values[1]) {
        return { results: [] };
      }

      return {
        results: [
          { mission_data: row.mission_data } as T,
        ],
      };
    }

    throw new Error("SELECT all non simulé : " + query);
  }

  async batch(statements: FakeStatement[]): Promise<any[]> {
    const output: any[] = [];

    for (const statement of statements) {
      const { query, values } = statement;

      if (query.includes("UPDATE missions")) {
        // Mise à jour d'une mission lors d'une transition d'étape.
        if (values.length === 7) {
          const [
            newMissionData,
            newStatus,
            updatedAt,
            completedAt,
            missionId,
            userId,
            expectedData,
          ] = values;

          const row = this.missions.get(String(missionId));
          const ok =
            row &&
            row.user_id === userId &&
            row.mission_data === expectedData;

          if (ok) {
            row.mission_data = newMissionData;
            row.status = newStatus;
            row.updated_at = updatedAt;
            row.completed_at = completedAt;
          }

          this.lastChanges = ok ? 1 : 0;
          output.push({
            meta: { changes: this.lastChanges },
          });
          continue;
        }
        const [
          newMissionData,
          newStatus,
          updatedAt,
          missionId,
          userId,
          expectedData,
          approvalId,
          approvalUserId,
          toolId,
          expiresAt,
        ] = values;

        const row = this.missions.get(String(missionId));
        const approval = this.approvals.get(String(approvalId));

        const ok =
          row &&
          row.user_id === userId &&
          row.mission_data === expectedData &&
          approval &&
          approval.user_id === approvalUserId &&
          approval.tool_id === toolId &&
          approval.status === "pending" &&
          approval.expires_at > String(expiresAt);

        if (ok) {
          row.mission_data = newMissionData;
          row.status = newStatus;
          row.updated_at = updatedAt;
        }

        this.lastChanges = ok ? 1 : 0;

        output.push({
          meta: { changes: this.lastChanges },
        });

        continue;
      }

      if (query.includes("INSERT INTO mission_step_events")) {
        if (query.includes("SELECT NULL")) {
          if (this.lastChanges === 0) {
            throw new Error(
              "Garde transactionnelle : opération précédente sans modification."
            );
          }

          output.push({
            meta: { changes: 0 },
          });

          continue;
        }

        if (query.includes("'approved'")) {
          const [
            id,
            missionId,
            stepId,
            userId,
            actorUserId,
            nextStatus,
            createdAt,
            approvalId,
            approvalUserId,
            checkedMissionId,
            checkedUserId,
            missionData,
          ] = values;

          const approval = this.approvals.get(String(approvalId));
          const mission = this.missions.get(String(checkedMissionId));

          const ok =
            this.lastChanges === 1 &&
            approval &&
            approval.user_id === approvalUserId &&
            approval.status === "approved" &&
            mission &&
            mission.user_id === checkedUserId &&
            mission.mission_data === missionData;

          if (ok) {
            this.events.push({
              id,
              mission_id: missionId,
              step_id: stepId,
              user_id: userId,
              actor_user_id: actorUserId,
              event_type: "approved",
              from_status: "awaiting_approval",
              to_status: nextStatus,
              created_at: createdAt,
            });
          }

          this.lastChanges = ok ? 1 : 0;

          output.push({
            meta: { changes: this.lastChanges },
          });

          continue;
        }

        if (this.lastChanges === 1) {
          this.events.push({
            id: values[0],
            mission_id: values[1],
            step_id: values[2],
            user_id: values[3],
            actor_user_id: values[4],
            event_type: values[5],
            from_status: values[6],
            to_status: values[7],
            created_at: values[8],
          });

          output.push({
            meta: { changes: 1 },
          });
        } else {
          output.push({
            meta: { changes: 0 },
          });
        }

        this.lastChanges = output[output.length - 1].meta.changes;

        continue;
      }

      if (
        query.includes("UPDATE action_approvals") &&
        query.includes("SET status = 'approved'")
      ) {
        const [
          approvedAt,
          approvalId,
          userId,
          toolId,
          expiresAt,
          missionId,
          missionUserId,
          missionData,
        ] = values;

        const approval = this.approvals.get(String(approvalId));
        const mission = this.missions.get(String(missionId));

        const ok =
          this.lastChanges === 1 &&
          approval &&
          approval.user_id === userId &&
          approval.tool_id === toolId &&
          approval.status === "pending" &&
          approval.expires_at > String(expiresAt) &&
          mission &&
          mission.user_id === missionUserId &&
          mission.mission_data === missionData;

        if (ok) {
          approval.status = "approved";
          approval.approved_at = approvedAt;
        }

        this.lastChanges = ok ? 1 : 0;

        output.push({
          meta: { changes: this.lastChanges },
        });

        continue;
      }

      throw new Error("Batch SQL non simulé : " + query);
    }

    return output;
  }
}

describe("ANGUS — Approbation et exécution IA d'une étape", () => {
  it("n'exécute l'IA qu'après approbation et empêche la réutilisation", async () => {
    const db = new FakeDatabase();
    const userId = "user-ai-approved";
    const missionId = "mission-ai-approved";
    const stepId = "step-ai-approved";
    const now = new Date().toISOString();

    db.missions.set(missionId, {
      id: missionId,
      user_id: userId,
      updated_at: now,
      mission_data: JSON.stringify({
        id: missionId,
        userId,
        title: "Mission IA",
        objective: "Valider le circuit d'exécution IA",
        status: "awaiting_approval",
        createdAt: now,
        updatedAt: now,
        steps: [{
          id: stepId,
          missionId,
          title: "Analyser",
          description: "Produire une analyse concrète",
          status: "awaiting_approval",
          skillIds: [],
          toolIds: [],
          requiredPermissions: ["prepare"],
          dependsOn: [],
        }],
      }),
    });

    const provider: AIProvider = {
      id: "groq",
      model: "openai/gpt-oss-120b",
      generate: vi.fn().mockResolvedValue(
        "Analyse IA enregistrée."
      ),
    };

    const registry = new ActionHandlerRegistry();

    registerMissionStepAIActionHandler(
      registry,
      db as unknown as MissionStepAIExecutionDatabase,
      provider
    );

    const payload = { missionId, stepId };

    const approval = await createActionApproval(
      db as unknown as ApprovalDatabase,
      {
        userId,
        toolId: "mission.step.execute-ai",
        payload,
      }
    );

    expect(
      db.approvals.get(approval.approvalId)?.status
    ).toBe("pending");

    expect(provider.generate).not.toHaveBeenCalled();

    const decision = await decideActionApproval(
      db as unknown as ApprovalDatabase,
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
      db as unknown as ApprovalDatabase,
      registry,
      {
        approvalId: approval.approvalId,
        userId,
        permissions: ["read", "modify", "prepare"],
      }
    );

    expect(execution).toMatchObject({
      success: true,
      status: "executed",
      result: {
        status: "completed",
        missionId,
        stepId,
        result: {
          content: "Analyse IA enregistrée.",
          provider: "groq",
          model: "openai/gpt-oss-120b",
        },
      },
    });

    expect(provider.generate).toHaveBeenCalledTimes(1);

    const saved = JSON.parse(
      String(db.missions.get(missionId)?.mission_data)
    );

    expect(saved.steps[0].status).toBe("completed");

    expect(saved.steps[0].result).toEqual({
      content: "Analyse IA enregistrée.",
      provider: "groq",
      model: "openai/gpt-oss-120b",
    });

    expect(
      db.events.map((event) => event.event_type)
    ).toEqual(["approved", "started", "completed"]);

    expect(
      db.approvals.get(approval.approvalId)?.status
    ).toBe("consumed");

    const secondExecution = await executeApprovedAction(
      db as unknown as ApprovalDatabase,
      registry,
      {
        approvalId: approval.approvalId,
        userId,
        permissions: ["read", "modify", "prepare"],
      }
    );

    expect(secondExecution).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(provider.generate).toHaveBeenCalledTimes(1);
    expect(db.events).toHaveLength(3);
  });

  it("autorise une seule reprise après échec fournisseur", async () => {
    const db = new FakeDatabase();
    const userId = "user-ai-retry";
    const missionId = "mission-ai-retry";
    const stepId = "step-ai-retry";
    const now = new Date().toISOString();

    db.missions.set(missionId, {
      id: missionId,
      user_id: userId,
      updated_at: now,
      mission_data: JSON.stringify({
        id: missionId,
        userId,
        title: "Mission reprise",
        objective: "Tester la reprise unique",
        status: "awaiting_approval",
        createdAt: now,
        updatedAt: now,
        steps: [{
          id: stepId,
          missionId,
          title: "Analyser",
          description: "Étape de test",
          status: "awaiting_approval",
          skillIds: [],
          toolIds: [],
          requiredPermissions: ["prepare"],
          dependsOn: [],
        }],
      }),
    });

    const provider: AIProvider = {
      id: "groq",
      model: "retry-model",
      generate: vi.fn()
        .mockRejectedValueOnce(new Error("Panne fournisseur"))
        .mockResolvedValueOnce("Reprise réussie."),
    };

    const registry = new ActionHandlerRegistry();

    registerMissionStepAIActionHandler(
      registry,
      db as unknown as MissionStepAIExecutionDatabase,
      provider
    );

    const approval = await createActionApproval(
      db as unknown as ApprovalDatabase,
      {
        userId,
        toolId: "mission.step.execute-ai",
        payload: { missionId, stepId },
      }
    );

    await decideActionApproval(
      db as unknown as ApprovalDatabase,
      {
        approvalId: approval.approvalId,
        userId,
        decision: "approved",
      }
    );

    const execute = () => executeApprovedAction(
      db as unknown as ApprovalDatabase,
      registry,
      {
        approvalId: approval.approvalId,
        userId,
        permissions: ["read", "modify", "prepare"],
      }
    );

    // Première exécution : le fournisseur échoue.
    const first = await execute();

    expect(first).toMatchObject({
      success: true,
      result: { status: "failed" },
    });

    expect(provider.generate).toHaveBeenCalledTimes(1);

    expect(
      db.approvals.get(approval.approvalId)?.retry_count
    ).toBe(0);

    const missionRow = db.missions.get(missionId)!;
    const failedMission = JSON.parse(
      String(missionRow.mission_data)
    );

    expect(failedMission.steps[0].status).toBe("failed");

    // Une étape qui n'est plus en échec ne consomme pas la reprise.
    failedMission.steps[0].status = "ready";
    missionRow.mission_data = JSON.stringify(failedMission);

    const blocked = await execute();

    expect(blocked).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(
      db.approvals.get(approval.approvalId)?.retry_count
    ).toBe(0);

    expect(provider.generate).toHaveBeenCalledTimes(1);

    // L'étape est toujours en échec : la reprise devient autorisée.
    failedMission.steps[0].status = "failed";
    missionRow.mission_data = JSON.stringify(failedMission);

    const retry = await execute();

    expect(retry).toMatchObject({
      success: true,
      result: {
        status: "completed",
        result: {
          content: "Reprise réussie.",
        },
      },
    });

    expect(provider.generate).toHaveBeenCalledTimes(2);

    expect(
      db.approvals.get(approval.approvalId)?.retry_count
    ).toBe(1);

    // Une seconde reprise est définitivement refusée.
    const replay = await execute();

    expect(replay).toEqual({
      success: false,
      reason: "not_available",
    });

    expect(provider.generate).toHaveBeenCalledTimes(2);

    expect(
      db.approvals.get(approval.approvalId)?.retry_count
    ).toBe(1);

    expect(
      db.events.map((event) => event.event_type)
    ).toEqual([
      "approved",
      "started",
      "failed",
      "started",
      "completed",
    ]);
  });
});
