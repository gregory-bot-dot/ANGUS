
export interface ConversationMessage {
  role: "user" | "assistant";
  content: string;
}

interface ConversationStatement {
  bind(...values: unknown[]): ConversationStatement;
  all<T>(): Promise<{ results?: T[] }>;
    run(): Promise<unknown>;
}

export interface ConversationDatabase {
  prepare(query: string): ConversationStatement;
}

export async function getConversationHistory(
  database: ConversationDatabase,
  userId: string,
  conversationId: string
): Promise<ConversationMessage[]> {
  if (!userId.trim() || !conversationId.trim()) {
    throw new Error("Identité ou conversation invalide.");
  }

  const result = await database.prepare(
    `SELECT role, content FROM conversation_messages
     WHERE user_id = ? AND conversation_id = ?
     AND deleted_at IS NULL
     ORDER BY created_at DESC LIMIT 12`
  ).bind(userId, conversationId).all<ConversationMessage>();

  if (!Array.isArray(result.results)) {
    throw new Error("Historique conversationnel indisponible.");
  }

  return result.results.reverse();
}
export async function saveConversationMessage(
  database: ConversationDatabase,
  userId: string,
  conversationId: string,
  role: "user" | "assistant",
  content: string
): Promise<void> {
  if (
    !userId.trim() ||
    !conversationId.trim() ||
    !content.trim()
  ) {
    throw new Error("Message ou conversation invalide.");
  }

  await database.prepare(
    `INSERT INTO conversation_messages
     (id, user_id, conversation_id, role, content)
     VALUES (?, ?, ?, ?, ?)`
  ).bind(
    crypto.randomUUID(),
    userId,
    conversationId,
    role,
    content.trim()
  ).run();
}