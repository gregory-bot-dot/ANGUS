-- ANGUS — Migration 0007
-- Autorise une seule reprise de l'exécution IA après un échec fournisseur.

ALTER TABLE action_approvals
ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0
CHECK (retry_count BETWEEN 0 AND 1);