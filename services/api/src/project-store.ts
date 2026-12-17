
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
