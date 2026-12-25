-- ANGUS — Migration 0012
-- Autorise l'état de mission awaiting_input sans perdre les données existantes.

CREATE TABLE missions_new (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  project_id TEXT REFERENCES projects(id),
  title TEXT NOT NULL,
  objective TEXT NOT NULL,
  status TEXT NOT NULL
    CHECK (
      status IN (
        'draft',
        'planned',
        'awaiting_approval',
        'awaiting_input',
        'running',
        'paused',
        'completed',
        'failed',
        'cancelled'
      )
    ),
  mission_data TEXT NOT NULL
    CHECK (json_valid(mission_data)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);

INSERT INTO missions_new (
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
SELECT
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
FROM missions;

DROP TABLE missions;
ALTER TABLE missions_new RENAME TO missions;

CREATE INDEX idx_missions_user_updated
ON missions (user_id, updated_at DESC);

CREATE INDEX idx_missions_user_status
ON missions (user_id, status);

CREATE INDEX idx_missions_user_project
ON missions (user_id, project_id);
