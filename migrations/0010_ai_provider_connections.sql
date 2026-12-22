
-- ANGUS — Migration 0010
-- Connexions aux fournisseurs IA, isolées par utilisateur.
-- Les clés API sont chiffrées côté Worker avant insertion.

CREATE TABLE IF NOT EXISTS ai_provider_connections (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  provider_id TEXT NOT NULL
    CHECK (length(trim(provider_id)) > 0),
  display_name TEXT NOT NULL
    CHECK (length(trim(display_name)) > 0),
  model TEXT,
  encrypted_api_key TEXT NOT NULL
    CHECK (length(trim(encrypted_api_key)) > 0),
  key_last4 TEXT,
  status TEXT NOT NULL DEFAULT 'disabled'
    CHECK (status IN ('active', 'disabled')),
  priority INTEGER NOT NULL DEFAULT 100
    CHECK (priority >= 0),
  is_primary INTEGER NOT NULL DEFAULT 0
    CHECK (is_primary IN (0, 1)),
  last_test_status TEXT NOT NULL DEFAULT 'untested'
    CHECK (last_test_status IN ('untested', 'success', 'failure')),
  last_tested_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_provider_connections_user_updated
ON ai_provider_connections (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_provider_connections_user_routing
ON ai_provider_connections (user_id, status, is_primary DESC, priority ASC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_provider_connections_one_primary
ON ai_provider_connections (user_id)
WHERE is_primary = 1;
