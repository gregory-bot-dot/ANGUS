
export interface ConversationMessage {
  role: "user" | "assistant";
  content: string;
}

interface ConversationStatement {
  bind(...values: unknown[]): ConversationStatement;
  all<T>(): Promise<{ results?: T[] }>;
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
