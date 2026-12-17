
import type { MissionStatus } from "../../../packages/contracts/src/index.js";

interface MissionTransitionStatement {
  bind(...values: unknown[]): MissionTransitionStatement;
}

export interface MissionTransitionDatabase {
  prepare(query: string): MissionTransitionStatement;
  batch(statements: any[]): Promise<any[]>;
}

export type MissionTransition = "pause" | "resume" | "cancel";

const TRANSITIONS: Record<
  MissionTransition,
  { from: MissionStatus[]; to: MissionStatus; event: string }
> = {
  pause: {
    from: ["planned", "running"],
    to: "paused",
    event: "paused",
  },
  resume: {
    from: ["paused"],
    to: "planned",
    event: "resumed",
  },
  cancel: {
    from: ["planned", "paused", "awaiting_approval", "failed"],
    to: "cancelled",
    event: "cancelled",
  },
};

export async function transitionMission(
  database: MissionTransitionDatabase,
  input: {
    missionId: string;
    userId: string;
    transition: MissionTransition;
    expectedStatus: MissionStatus;
  },
  now = new Date()
): Promise<{
  status: "updated" | "not_found_or_conflict";
  toStatus?: MissionStatus;
}> {
  if (
    !input ||
    typeof input.missionId !== "string" ||
    !input.missionId.trim() ||
    input.missionId.length > 128 ||
    typeof input.userId !== "string" ||
    !input.userId.trim()
  ) {
    throw new Error("Contexte de transition invalide.");
  }

  const definition = TRANSITIONS[input.transition];

  if (
    !definition ||
    !definition.from.includes(input.expectedStatus)
  ) {
    throw new Error("Transition de mission invalide.");
  }

  const updatedAt = now.toISOString();
  const eventId = crypto.randomUUID();

  const runningStepGuard =
    input.transition === "pause" &&
    input.expectedStatus === "running"
      ? `AND NOT EXISTS (
           SELECT 1
           FROM json_each(mission_data, '$.steps') AS step
           WHERE json_extract(step.value, '$.status') = 'running'
         )`
      : "";

  const update = database
    .prepare(
      `UPDATE missions
       SET status = ?,
           mission_data = json_set(
             mission_data,
             '$.status', ?,
             '$.updatedAt', ?
           ),
           updated_at = ?
       WHERE id = ?
         AND user_id = ?
         AND status = ?
         ${runningStepGuard}`
    )
    .bind(
      definition.to,
      definition.to,
      updatedAt,
      updatedAt,
      input.missionId,
      input.userId,
      input.expectedStatus
    );

  const insertEvent = database
    .prepare(
      `INSERT INTO mission_events (
         id,
         mission_id,
         user_id,
         actor_user_id,
         event_type,
         from_status,
         to_status,
         created_at
       )
       SELECT ?, ?, ?, ?, ?, ?, ?, ?
       WHERE changes() = 1`
    )
    .bind(
      eventId,
      input.missionId,
      input.userId,
      input.userId,
      definition.event,
      input.expectedStatus,
      definition.to,
      updatedAt
    );

  const results = await database.batch([
    update,
    insertEvent,
  ]);

  if ((results[0]?.meta?.changes ?? 0) !== 1) {
    return { status: "not_found_or_conflict" };
  }

  if ((results[1]?.meta?.changes ?? 0) !== 1) {
    throw new Error("Historique de mission non enregistré.");
  }

  return {
    status: "updated",
    toStatus: definition.to,
  };
}
