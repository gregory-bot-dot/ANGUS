
export type MemoryCategory =
  | "personal"
  | "preference"
  | "project"
  | "knowledge";

export type MemorySource =
  | "user_confirmed"
  | "assistant_approved";

export interface MemoryEntry {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  source: MemorySource;
  created_at: string;
  updated_at: string;
}

interface MemoryQueryResult<T> {
  results?: T[];
}

interface MemoryStatement {
  bind(...values: unknown[]): MemoryStatement;
  all<T>(): Promise<MemoryQueryResult<T>>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface MemoryDatabase {
  prepare(query: string): MemoryStatement;
}

const VALID_CATEGORIES: MemoryCategory[] = [
  "personal",
  "preference",
  "project",
  "knowledge",
];

/**
 * Vérifie l'identifiant utilisateur.
 * Celui-ci doit toujours provenir de Firebase côté serveur.
 */
function validateUserId(userId: string): void {
  if (
    typeof userId !== "string" ||
    !userId.trim()
  ) {
    throw new Error("Identifiant utilisateur invalide.");
  }
}

/**
 * Liste les souvenirs actifs d'un utilisateur.
 */
export async function listMemories(
  database: MemoryDatabase,
  userId: string
): Promise<MemoryEntry[]> {
  validateUserId(userId);

  const result = await database
    .prepare(
      `SELECT
        id,
        category,
        title,
        content,
        source,
        created_at,
        updated_at
      FROM memory_entries
      WHERE user_id = ?
      AND archived_at IS NULL
      ORDER BY updated_at DESC
      LIMIT 200`
    )
    .bind(userId)
    .all<MemoryEntry>();

  if (!Array.isArray(result.results)) {
    throw new Error("Impossible de lire la mémoire.");
  }

  return result.results;
}

/**
 * Enregistre un souvenir après validation explicite.
 * La source est définie par le serveur, jamais par le navigateur.
 */
export async function saveMemory(
  database: MemoryDatabase,
  userId: string,
  category: MemoryCategory,
  title: string,
  content: string,
  source: MemorySource
): Promise<{ id: string; status: "saved" }> {
  validateUserId(userId);

  if (!VALID_CATEGORIES.includes(category)) {
    throw new Error("Catégorie de mémoire invalide.");
  }

  if (
    source !== "user_confirmed" &&
    source !== "assistant_approved"
  ) {
    throw new Error("Validation de mémoire invalide.");
  }

  if (
    typeof title !== "string" ||
    !title.trim() ||
    title.length > 200
  ) {
    throw new Error("Titre invalide.");
  }

  if (
    typeof content !== "string" ||
    !content.trim() ||
    content.length > 10000
  ) {
    throw new Error("Contenu invalide.");
  }

  const id = crypto.randomUUID();

  await database
    .prepare(
      `INSERT INTO memory_entries (
        id,
        user_id,
        category,
        title,
        content,
        source
      )
      VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      userId,
      category,
      title.trim(),
      content.trim(),
      source
    )
    .run();

  return {
    id,
    status: "saved",
  };
}

/**
 * Archive un souvenir appartenant à l'utilisateur connecté.
 * Un utilisateur ne peut pas archiver le souvenir d'un autre.
 */
export async function archiveMemory(
  database: MemoryDatabase,
  userId: string,
  memoryId: string
): Promise<{ status: "archived" | "not_found" }> {
  validateUserId(userId);

  if (
    typeof memoryId !== "string" ||
    !memoryId.trim()
  ) {
    throw new Error("Identifiant de mémoire invalide.");
  }

  const result = await database
  .prepare(
    `UPDATE memory_entries
    SET archived_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE id = ?
    AND user_id = ?
    AND archived_at IS NULL`
  )
  .bind(memoryId, userId)
  .run();

return {
  status: result.meta?.changes ? "archived" : "not_found",
};
}
