
import type {
  Project,
  ProjectStatus,
} from "../../../packages/contracts/src/index.js";

interface ProjectQueryResult<T> {
  results?: T[];
}

interface ProjectStatement {
  bind(...values: unknown[]): ProjectStatement;
  all<T>(): Promise<ProjectQueryResult<T>>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface ProjectDatabase {
  prepare(query: string): ProjectStatement;
}

interface ProjectRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  created_at: string;
  updated_at: string;
}

const VALID_STATUSES: ProjectStatus[] = [
  "active",
  "paused",
  "completed",
  "archived",
];
function validateUserId(userId: string): void {
  if (typeof userId !== "string" || !userId.trim()) {
    throw new Error("Identifiant utilisateur invalide.");
  }
}

function validateProject(project: Project, userId: string): void {
  if (!project || typeof project !== "object") {
    throw new Error("Projet invalide.");
  }

  if (project.userId !== userId) {
    throw new Error("Le projet n'appartient pas à cet utilisateur.");
  }

  if (
    typeof project.id !== "string" ||
    !project.id.trim() ||
    typeof project.name !== "string" ||
    !project.name.trim() ||
    !VALID_STATUSES.includes(project.status) ||
    !Number.isFinite(Date.parse(project.createdAt)) ||
    !Number.isFinite(Date.parse(project.updatedAt))
  ) {
    throw new Error("Données de projet invalides.");
  }
}
function parseProject(row: ProjectRow): Project {
  const project: Project = {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

  validateProject(project, row.user_id);
  return project;
}

/**
 * Enregistre un nouveau projet.
 */
export async function saveProject(
  database: ProjectDatabase,
  userId: string,
  project: Project
): Promise<{ id: string; status: "saved" }> {
  validateUserId(userId);
  validateProject(project, userId);

  await database
    .prepare(
      `INSERT INTO projects (
        id, user_id, name, description, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      project.id,
      userId,
      project.name,
      project.description,
      project.status,
      project.createdAt,
      project.updatedAt
    )
    .run();

  return {
    id: project.id,
    status: "saved",
  };
}

/**
 * Retrouve un projet appartenant à l'utilisateur connecté.
 */
export async function getProject(
  database: ProjectDatabase,
  userId: string,
  projectId: string
): Promise<Project | null> {
  validateUserId(userId);

  if (typeof projectId !== "string" || !projectId.trim()) {
    throw new Error("Identifiant de projet invalide.");
  }

  const result = await database
    .prepare(
      `SELECT * FROM projects
       WHERE id = ? AND user_id = ?
       LIMIT 1`
    )
    .bind(projectId, userId)
    .all<ProjectRow>();

  const row = result.results?.[0];
  return row ? parseProject(row) : null;
}

/**
 * Liste les projets de l'utilisateur connecté.
 */
export async function listProjects(
  database: ProjectDatabase,
  userId: string
): Promise<Project[]> {
  validateUserId(userId);

  const result = await database
    .prepare(
      `SELECT * FROM projects
       WHERE user_id = ?
       ORDER BY updated_at DESC
       LIMIT 100`
    )
    .bind(userId)
    .all<ProjectRow>();

  if (!Array.isArray(result.results)) {
    throw new Error("Impossible de lire les projets.");
  }

  return result.results.map(parseProject);
}

/**
 * Met à jour un projet appartenant à l'utilisateur connecté.
 */
export async function updateProject(
  database: ProjectDatabase,
  userId: string,
  project: Project
): Promise<{ id: string; status: "updated" | "not_found" }> {
  validateUserId(userId);
  validateProject(project, userId);
  const result = await database
    .prepare(
      `UPDATE projects
       SET name = ?, description = ?, status = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    )
    .bind(
      project.name,
      project.description,
      project.status,
      project.updatedAt,
      project.id,
      userId
    )
    .run();
  return {
    id: project.id,
    status: result.meta?.changes ? "updated" : "not_found",
  };
}

