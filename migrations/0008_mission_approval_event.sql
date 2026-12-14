-- ANGUS — Migration 0008
-- Ajoute la traçabilité de l'approbation explicite d'une mission.

CREATE TABLE mission_events_new (
  id TEXT PRIMARY KEY NOT NULL,
  mission_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  event_type TEXT NOT NULL
    CHECK (
      event_type IN (
        'paused',
        'resumed',
        'cancelled',
        'approved'
      )
    ),
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL
    CHECK (
      to_status IN (
        'paused',
        'planned',
        'cancelled'
      )
    ),
  created_at TEXT NOT NULL
);

INSERT INTO mission_events_new (
  id,
  mission_id,
  user_id,
  actor_user_id,
  event_type,
  from_status,
  to_status,
  created_at
)
SELECT
  id,
  mission_id,
  user_id,
  actor_user_id,
  event_type,
  from_status,
  to_status,
  created_at
FROM mission_events;

DROP TABLE mission_events;

ALTER TABLE mission_events_new
RENAME TO mission_events;

CREATE INDEX idx_mission_events_user_mission
ON mission_events (user_id, mission_id, created_at DESC);