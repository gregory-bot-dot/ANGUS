
export interface MissionStepEvent {
  id: string;
  mission_id: string;
  step_id: string;
  user_id: string;
  actor_user_id: string;
  event_type: "started" | "completed" | "failed" | "approved";
  from_status: string;
  to_status: string;
  created_at: string;
}

interface MissionStepEventStatement {
  bind(...values: unknown[]): MissionStepEventStatement;
  all<T>(): Promise<{ results?: T[] }>;
}

export interface MissionStepEventDatabase {
  prepare(query: string): MissionStepEventStatement;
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
 * Consulte l'historique détaillé des étapes
 * d'une mission appartenant à l'utilisateur authentifié.
 */
export async function listMissionStepEvents(
  database: MissionStepEventDatabase,
  userId: string,
  missionId: string,
  limit = 100
): Promise<MissionStepEvent[]> {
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
         step_id,
         user_id,
         actor_user_id,
         event_type,
         from_status,
         to_status,
         created_at
       FROM mission_step_events
       WHERE user_id = ?
         AND mission_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT ?`
    )
    .bind(userId, missionId, limit)
    .all<MissionStepEvent>();

  if (!Array.isArray(result.results)) {
    throw new Error("Impossible de lire l'historique des étapes.");
  }

  return result.results;
}
