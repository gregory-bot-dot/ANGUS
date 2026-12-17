
-- ANGUS — Migration 0009
-- Registre central des projets.

CREATE TABLE projects (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'completed', 'archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_projects_user_updated
ON projects (user_id, updated_at DESC);

ALTER TABLE missions
ADD COLUMN project_id TEXT REFERENCES projects(id);

CREATE INDEX idx_missions_user_project
ON missions (user_id, project_id);
