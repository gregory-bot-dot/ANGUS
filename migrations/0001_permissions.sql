
-- ANGUS — Migration 0001
-- Stockage sécurisé et historique des permissions.

CREATE TABLE user_permissions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  permission TEXT NOT NULL
    CHECK (
      permission IN (
        'read',
        'prepare',
        'modify',
        'sensitive'
      )
    ),
  granted_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  granted_by TEXT NOT NULL
    CHECK (length(trim(granted_by)) > 0),
  revoked_at TEXT
);

-- Une seule attribution active par permission et utilisateur.
-- Une permission révoquée pourra être attribuée à nouveau.
CREATE UNIQUE INDEX idx_user_permissions_active
ON user_permissions (user_id, permission)
WHERE revoked_at IS NULL;

-- Accélère la recherche des permissions d'un utilisateur.
CREATE INDEX idx_user_permissions_user
ON user_permissions (user_id);

-- Accélère la recherche des permissions actives.
CREATE INDEX idx_user_permissions_active_user
ON user_permissions (user_id, revoked_at);
