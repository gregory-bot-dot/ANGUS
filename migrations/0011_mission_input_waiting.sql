-- ANGUS — Migration 0011
-- Autorise les missions et étapes à attendre des précisions utilisateur.

CREATE TABLE IF NOT EXISTS mission_input_waiting_migration (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  applied_at TEXT NOT NULL
);

INSERT OR IGNORE INTO mission_input_waiting_migration (id, applied_at)
VALUES (1, CURRENT_TIMESTAMP);
