
CREATE TABLE IF NOT EXISTS action_approvals (
  approval_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tool_id TEXT NOT NULL,
  action_payload TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (
      status IN (
        'pending',
        'approved',
        'rejected',
        'consumed',
        'expired'
      )
    ),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  approved_at TEXT,
  consumed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_action_approvals_user
ON action_approvals(user_id, status);

CREATE INDEX IF NOT EXISTS idx_action_approvals_expiry
ON action_approvals(status, expires_at);
