
import type { Mission, MissionStatus } from "../../../packages/contracts/src/index.js";

interface MissionQueryResult<T> {
  results?: T[];
}

interface MissionStatement {
  bind(...values: unknown[]): MissionStatement;
  all<T>(): Promise<MissionQueryResult<T>>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

interface MissionBatchDatabase extends MissionDatabase {
  batch<T = unknown>(statements: MissionStatement[]): Promise<T[]>;
}

export interface MissionDatabase {
  prepare(query: string): MissionStatement;
}

interface MissionRow {
  mission_data: string;
  project_id?: string | null;
}

interface ProjectRow {
  id: string;
}

const VALID_STATUSES: MissionStatus[] = [
  "draft",
  "planned",
  "awaiting_approval",
  "awaiting_input",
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

function validateMission(mission: Mission, userId: string): void {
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

  if (
    mission.projectId !== undefined &&
    (typeof mission.projectId !== "string" || !mission.projectId.trim())
  ) {
    throw new Error("Identifiant de projet invalide.");
  }
}

async function validateProjectOwnership(
  database: MissionDatabase,
  userId: string,
  projectId?: string
): Promise<void> {
  if (projectId === undefined) return;

  const result = await database
    .prepare(
      `SELECT id
       FROM projects
       WHERE id = ?
       AND user_id = ?
       LIMIT 1`
    )
    .bind(projectId, userId)
    .all<ProjectRow>();

  if (!result.results?.length) {
    throw new Error(
      "Le projet n'existe pas ou n'appartient pas à cet utilisateur."
    );
  }
}

function parseMission(
  data: string,
  projectId?: string | null
): Mission {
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

  const parsed = mission as Mission;

  if (projectId !== undefined) {
    if (projectId === null) {
      delete parsed.projectId;
    } else {
      parsed.projectId = projectId;
    }
  }

  return parsed;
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

  await validateProjectOwnership(database, userId, mission.projectId);

  await database
    .prepare(
      `INSERT INTO missions (
        id,
        user_id,
        project_id,
        title,
        objective,
        status,
        mission_data,
        created_at,
        updated_at,
        completed_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      mission.id,
      userId,
      mission.projectId ?? null,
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
      `SELECT mission_data, project_id
       FROM missions
       WHERE id = ?
       AND user_id = ?
       LIMIT 1`
    )
    .bind(missionId, userId)
    .all<MissionRow>();

  const row = result.results?.[0];

  return row
    ? parseMission(row.mission_data, row.project_id)
    : null;
}

/**
 * Liste les missions de l'utilisateur.
 * Un projectId permet de limiter la liste à un projet.
 */
export async function listMissions(
  database: MissionDatabase,
  userId: string,
  projectId?: string
): Promise<Mission[]> {
  validateUserId(userId);

  if (
    projectId !== undefined &&
    (typeof projectId !== "string" || !projectId.trim())
  ) {
    throw new Error("Identifiant de projet invalide.");
  }

  const query = projectId === undefined
    ? `SELECT mission_data, project_id
       FROM missions
       WHERE user_id = ?
       ORDER BY updated_at DESC
       LIMIT 100`
    : `SELECT mission_data, project_id
       FROM missions
       WHERE user_id = ?
       AND project_id = ?
       ORDER BY updated_at DESC
       LIMIT 100`;

  const statement = database.prepare(query);
  const bound = projectId === undefined
    ? statement.bind(userId)
    : statement.bind(userId, projectId);

  const result = await bound.all<MissionRow>();

  if (!Array.isArray(result.results)) {
    throw new Error("Impossible de lire les missions.");
  }

  return result.results.map((row) =>
    parseMission(row.mission_data, row.project_id)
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

  await validateProjectOwnership(database, userId, mission.projectId);

  const result = await database
    .prepare(
      `UPDATE missions
       SET project_id = ?,
           title = ?,
           objective = ?,
           status = ?,
           mission_data = ?,
           updated_at = ?,
           completed_at = ?
       WHERE id = ?
       AND user_id = ?`
    )
    .bind(
      mission.projectId ?? null,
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


/**
 * Supprime une mission et ses événements, uniquement si elle appartient
 * à l'utilisateur et n'est pas en cours d'exécution.
 */
export async function deleteMission(
  database: MissionBatchDatabase,
  userId: string,
  missionId: string
): Promise<"deleted" | "not_found" | "running"> {
  validateUserId(userId);
  if (typeof missionId !== "string" || !missionId.trim() || missionId.length > 128 || missionId.includes("/")) {
    throw new Error("Identifiant de mission invalide.");
  }
  const mission = await getMission(database, userId, missionId);
  if (!mission) return "not_found";
  if (mission.status === "running") return "running";
  await database.batch([
    database.prepare("DELETE FROM mission_events WHERE user_id = ? AND mission_id = ?").bind(userId, missionId),
    database.prepare("DELETE FROM mission_step_events WHERE user_id = ? AND mission_id = ?").bind(userId, missionId),
    database.prepare("DELETE FROM missions WHERE user_id = ? AND id = ? AND status <> 'running'").bind(userId, missionId),
  ]);
  return "deleted";
}

/**
 * Vide l'historique supprimable du compte. Les missions en cours
 * sont conservées pour ne pas interrompre une exécution.
 */
export async function deleteAllMissions(
  database: MissionBatchDatabase,
  userId: string
): Promise<{ deleted: number; retainedRunning: number }> {
  validateUserId(userId);
  const rows = await database.prepare(
    "SELECT COUNT(*) AS count FROM missions WHERE user_id = ? AND status = 'running'"
  ).bind(userId).all<{ count: number }>();
  const retainedRunning = Number(rows.results?.[0]?.count ?? 0);
  const countRows = await database.prepare(
    "SELECT COUNT(*) AS count FROM missions WHERE user_id = ? AND status <> 'running'"
  ).bind(userId).all<{ count: number }>();
  const deleted = Number(countRows.results?.[0]?.count ?? 0);
  await database.batch([
    database.prepare("DELETE FROM mission_events WHERE user_id = ? AND mission_id IN (SELECT id FROM missions WHERE user_id = ? AND status <> 'running')").bind(userId, userId),
    database.prepare("DELETE FROM mission_step_events WHERE user_id = ? AND mission_id IN (SELECT id FROM missions WHERE user_id = ? AND status <> 'running')").bind(userId, userId),
    database.prepare("DELETE FROM missions WHERE user_id = ? AND status <> 'running'").bind(userId),
  ]);
  return { deleted, retainedRunning };
}
