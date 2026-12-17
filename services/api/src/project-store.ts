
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
