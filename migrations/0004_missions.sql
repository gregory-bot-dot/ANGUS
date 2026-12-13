
-- ANGUS — Migration 0004
-- Stockage durable des missions et de leur progression.

CREATE TABLE IF NOT EXISTS missions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  objective TEXT NOT NULL,
  status TEXT NOT NULL
    CHECK (
      status IN (
        'draft',
        'planned',
        'awaiting_approval',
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

-- Retrouver rapidement les missions d'un utilisateur.
CREATE INDEX IF NOT EXISTS idx_missions_user_updated
ON missions (user_id, updated_at DESC);

-- Filtrer les missions par état.
CREATE INDEX IF NOT EXISTS idx_missions_user_status
ON missions (user_id, status);
