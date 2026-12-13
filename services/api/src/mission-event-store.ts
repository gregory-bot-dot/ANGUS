
export interface MissionEvent {
  id: string;
  mission_id: string;
  user_id: string;
  actor_user_id: string;
  event_type: "paused" | "resumed" | "cancelled";
  from_status: string;
  to_status: string;
  created_at: string;
}

interface MissionEventStatement {
  bind(...values: unknown[]): MissionEventStatement;
  all<T>(): Promise<{ results?: T[] }>;
}

export interface MissionEventDatabase {
  prepare(query: string): MissionEventStatement;
}

function validateIdentifier(value: string): void {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 128
  ) {
    throw new Error("Identifiant invalide.");
  }
}

/**
 * Consulte l'historique d'une mission appartenant
 * exclusivement à l'utilisateur authentifié.
 */
export async function listMissionEvents(
  database: MissionEventDatabase,
  userId: string,
  missionId: string,
  limit = 100
): Promise<MissionEvent[]> {
  validateIdentifier(userId);
  validateIdentifier(missionId);

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("Limite d'historique invalide.");
  }

  const result = await database
    .prepare(
      `SELECT
         id,
         mission_id,
         user_id,
         actor_user_id,
         event_type,
         from_status,
         to_status,
         created_at
       FROM mission_events
       WHERE user_id = ?
         AND mission_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT ?`
    )
    .bind(userId, missionId, limit)
    .all<MissionEvent>();

  if (!Array.isArray(result.results)) {
    throw new Error("Impossible de lire l'historique.");
  }

  return result.results;
}
