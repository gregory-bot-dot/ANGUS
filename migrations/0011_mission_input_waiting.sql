-- ANGUS — Migration 0011
-- Autorise les transitions vers/depuis l'attente de précisions.

CREATE TABLE mission_step_events_new (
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
        'failed',
        'approved',
        'input_requested',
        'input_provided'
      )
    ),
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL
    CHECK (
      to_status IN (
        'pending',
        'ready',
        'running',
        'completed',
        'failed',
        'needs_input',
        'ready'
      )
    ),
  created_at TEXT NOT NULL
);

INSERT INTO mission_step_events_new (
  id, mission_id, step_id, user_id, actor_user_id,
  event_type, from_status, to_status, created_at
)
SELECT
  id, mission_id, step_id, user_id, actor_user_id,
  event_type, from_status, to_status, created_at
FROM mission_step_events;

DROP TABLE mission_step_events;
ALTER TABLE mission_step_events_new RENAME TO mission_step_events;

CREATE INDEX IF NOT EXISTS idx_mission_step_events_user_mission
ON mission_step_events (user_id, mission_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mission_step_events_step
ON mission_step_events (mission_id, step_id, created_at DESC);
