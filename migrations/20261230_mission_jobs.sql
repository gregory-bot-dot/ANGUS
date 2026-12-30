-- One durable job slot per owner and mission; duplicates share the same active job.
CREATE TABLE IF NOT EXISTS ai_mission_jobs (
  id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  issuer TEXT NOT NULL,
  authenticated_at TEXT NOT NULL,
  retry_step_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued','running','completed','failed')),
  outcome TEXT,
  error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(user_id, mission_id)
);
