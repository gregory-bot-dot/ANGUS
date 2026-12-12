
-- ANGUS — Migration 0002
-- Mémoire persistante et historique, isolés par utilisateur.

CREATE TABLE memory_entries (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL
    CHECK (category IN (
      'personal',
      'preference',
      'project',
      'knowledge'
    )),
  title TEXT NOT NULL
    CHECK (length(trim(title)) > 0),
  content TEXT NOT NULL
    CHECK (length(trim(content)) > 0),
  source TEXT NOT NULL
    CHECK (source IN (
      'user_confirmed',
      'assistant_approved'
    )),
  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  archived_at TEXT
);

CREATE INDEX idx_memory_entries_user_active
ON memory_entries (user_id, category, updated_at)
WHERE archived_at IS NULL;

CREATE TABLE conversation_messages (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL
    CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL
    CHECK (length(trim(content)) > 0),
  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);

CREATE INDEX idx_conversation_messages_user_conversation
ON conversation_messages (user_id, conversation_id, created_at)
WHERE deleted_at IS NULL;
