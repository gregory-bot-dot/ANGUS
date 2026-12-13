
-- ANGUS — Migration 0006
-- Historique des transitions des étapes de mission.

CREATE TABLE IF NOT EXISTS mission_step_events (
  id TEXT PRIMARY KEY NOT NULL,
  mission_id TEXT NOT NULL,
  step_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  event_type TEXT NOT NULL
    CHECK (
      event_type IN (
        'started',
        'completed',
        'failed'
      )
    ),
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL
    CHECK (
      to_status IN (
        'running',
        'completed',
        'failed'
      )
    ),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mission_step_events_user_mission
ON mission_step_events (
  user_id,
  mission_id,
  created_at DESC
);

CREATE INDEX IF NOT EXISTS idx_mission_step_events_step
ON mission_step_events (
  mission_id,
  step_id,
  created_at DESC
);
