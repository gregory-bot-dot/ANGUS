
import type { Mission, MissionStatus } from "../../../packages/contracts/src/index.js";

interface MissionQueryResult<T> {
  results?: T[];
}

interface MissionStatement {
  bind(...values: unknown[]): MissionStatement;
  all<T>(): Promise<MissionQueryResult<T>>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface MissionDatabase {
  prepare(query: string): MissionStatement;
}

interface MissionRow {
  mission_data: string;
}

const VALID_STATUSES: MissionStatus[] = [
  "draft",
  "planned",
  "awaiting_approval",
  "running",
  "paused",
  "completed",
  "failed",
  "cancelled",
];

function validateUserId(userId: string): void {
  if (typeof userId !== "string" || !userId.trim()) {
    throw new Error("Identifiant utilisateur invalide.");
  }
}

function validateMission(
  mission: Mission,
  userId: string
): void {
  if (!mission || typeof mission !== "object") {
    throw new Error("Mission invalide.");
  }

  if (mission.userId !== userId) {
    throw new Error("La mission n'appartient pas à cet utilisateur.");
  }

  if (
    typeof mission.id !== "string" ||
    !mission.id.trim() ||
    typeof mission.title !== "string" ||
    !mission.title.trim() ||
    typeof mission.objective !== "string" ||
    !mission.objective.trim() ||
    !VALID_STATUSES.includes(mission.status) ||
    !Array.isArray(mission.steps) ||
    !Number.isFinite(Date.parse(mission.createdAt)) ||
    !Number.isFinite(Date.parse(mission.updatedAt))
  ) {
    throw new Error("Données de mission invalides.");
  }
}

function parseMission(data: string): Mission {
  let mission: unknown;

  try {
    mission = JSON.parse(data);
  } catch {
    throw new Error("Données de mission corrompues.");
  }

  if (
    !mission ||
    typeof mission !== "object" ||
    !("id" in mission) ||
    !("userId" in mission) ||
    !("title" in mission) ||
    !("objective" in mission) ||
    !("status" in mission) ||
    !("steps" in mission)
  ) {
    throw new Error("Structure de mission invalide.");
  }

  if (
    typeof mission.id !== "string" ||
    typeof mission.userId !== "string" ||
    typeof mission.title !== "string" ||
    typeof mission.objective !== "string" ||
    typeof mission.status !== "string" ||
    !VALID_STATUSES.includes(mission.status as MissionStatus) ||
    !Array.isArray(mission.steps)
  ) {
    throw new Error("Contenu de mission invalide.");
  }

  return mission as Mission;
}

/**
 * Enregistre une nouvelle mission.
 */
export async function saveMission(
  database: MissionDatabase,
  userId: string,
  mission: Mission
): Promise<{ id: string; status: "saved" }> {
  validateUserId(userId);
  validateMission(mission, userId);

  await database
    .prepare(
      `INSERT INTO missions (
        id,
        user_id,
        title,
        objective,
        status,
        mission_data,
        created_at,
        updated_at,
        completed_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      mission.id,
      userId,
      mission.title,
      mission.objective,
      mission.status,
      JSON.stringify(mission),
      mission.createdAt,
      mission.updatedAt,
      mission.completedAt ?? null
    )
    .run();

  return {
    id: mission.id,
    status: "saved",
  };
}

/**
 * Retrouve une mission appartenant à l'utilisateur connecté.
 */
export async function getMission(
  database: MissionDatabase,
  userId: string,
  missionId: string
): Promise<Mission | null> {
  validateUserId(userId);

  if (typeof missionId !== "string" || !missionId.trim()) {
    throw new Error("Identifiant de mission invalide.");
  }

  const result = await database
    .prepare(
      `SELECT mission_data
       FROM missions
       WHERE id = ?
       AND user_id = ?
       LIMIT 1`
    )
    .bind(missionId, userId)
    .all<MissionRow>();

  const row = result.results?.[0];

  return row ? parseMission(row.mission_data) : null;
}

/**
 * Liste les missions de l'utilisateur connecté.
 */
export async function listMissions(
  database: MissionDatabase,
  userId: string
): Promise<Mission[]> {
  validateUserId(userId);

  const result = await database
    .prepare(
      `SELECT mission_data
       FROM missions
       WHERE user_id = ?
       ORDER BY updated_at DESC
       LIMIT 100`
    )
    .bind(userId)
    .all<MissionRow>();

  if (!Array.isArray(result.results)) {
    throw new Error("Impossible de lire les missions.");
  }

  return result.results.map((row) =>
    parseMission(row.mission_data)
  );
}

/**
 * Met à jour une mission appartenant à l'utilisateur connecté.
 */
export async function updateMission(
  database: MissionDatabase,
  userId: string,
  mission: Mission
): Promise<{ status: "updated" | "not_found" }> {
  validateUserId(userId);
  validateMission(mission, userId);

  const result = await database
    .prepare(
      `UPDATE missions
       SET title = ?,
           objective = ?,
           status = ?,
           mission_data = ?,
           updated_at = ?,
           completed_at = ?
       WHERE id = ?
       AND user_id = ?`
    )
    .bind(
      mission.title,
      mission.objective,
      mission.status,
      JSON.stringify(mission),
      mission.updatedAt,
      mission.completedAt ?? null,
      mission.id,
      userId
    )
    .run();

  return {
    status: result.meta?.changes ? "updated" : "not_found",
  };
}
