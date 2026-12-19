import {
  decryptProviderSecret,
  encryptProviderSecret,
} from "./provider-secrets.js";
interface ProviderConnectionStatement {
  bind(...values: unknown[]): ProviderConnectionStatement;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
}
export interface ProviderConnectionDatabase {
  prepare(query: string): ProviderConnectionStatement;
}
export type ProviderTestStatus =
  | "untested"
  | "success"
  | "failure";
export interface ProviderConnection {
  id: string;
  userId: string;
  providerId: string;
  displayName: string;
  model: string | null;
  keyLast4: string;
  status: "active" | "disabled";
  priority: number;
  isPrimary: boolean;
  lastTestStatus: ProviderTestStatus;
  lastTestedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
interface ProviderConnectionRow {
  id: string;
  user_id: string;
  provider_id: string;
  display_name: string;
  model: string | null;
  key_last4: string;
  status: "active" | "disabled";
  priority: number;
  is_primary: number;
  last_test_status: ProviderTestStatus;
  last_tested_at: string | null;
  created_at: string;
  updated_at: string;
}
interface ProviderSecretRow {
  encrypted_api_key: string;
}
export interface SaveProviderConnectionInput {
  providerId: string;
  displayName: string;
  model?: string | null;
  apiKey: string;
  priority?: number;
}
function validateText(
  value: string,
  field: string,
  maxLength: number,
): void {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > maxLength
  ) {
    throw new Error(`Invalid ${field}`);
  }
}
function toProviderConnection(
  row: ProviderConnectionRow,
): ProviderConnection {
  return {
    id: row.id,
    userId: row.user_id,
    providerId: row.provider_id,
    displayName: row.display_name,
    model: row.model,
    keyLast4: row.key_last4,
    status: row.status,
    priority: row.priority,
    isPrimary: row.is_primary === 1,
    lastTestStatus: row.last_test_status,
    lastTestedAt: row.last_tested_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
export async function listProviderConnections(
  database: ProviderConnectionDatabase,
  userId: string,
): Promise<ProviderConnection[]> {
  validateText(userId, "userId", 256);
  const result = await database
    .prepare(
      `SELECT
        id, user_id, provider_id, display_name, model, key_last4,
        status, priority, is_primary, last_test_status,
        last_tested_at, created_at, updated_at
      FROM ai_provider_connections
      WHERE user_id = ?
      ORDER BY is_primary DESC, priority ASC, updated_at DESC
      LIMIT 100`,
    )
    .bind(userId)
    .all<ProviderConnectionRow>();
  return result.results.map(toProviderConnection);
}
/**
 * Récupère et déchiffre une clé uniquement pour son propriétaire.
 * Cette fonction est réservée au traitement interne du Worker.
 * La clé ne doit jamais être renvoyée au navigateur.
 */
export async function getProviderConnectionSecret(
  database: ProviderConnectionDatabase,
  userId: string,
  id: string,
  encryptionSecret: string,
): Promise<string | null> {
  validateText(userId, "userId", 256);
  validateText(id, "id", 100);
  if (!encryptionSecret.trim()) {
    throw new Error("Provider encryption is not configured");
  }
  const result = await database
    .prepare(
      `SELECT encrypted_api_key
      FROM ai_provider_connections
      WHERE id = ? AND user_id = ?
      LIMIT 1`,
    )
    .bind(id, userId)
    .all<ProviderSecretRow>();
  const row = result.results[0];
  if (!row) {
    return null;
  }
  return decryptProviderSecret(
    row.encrypted_api_key,
    encryptionSecret,
  );
}
export async function saveProviderConnection(
  database: ProviderConnectionDatabase,
  userId: string,
  input: SaveProviderConnectionInput,
  encryptionSecret: string,
): Promise<ProviderConnection> {
  validateText(userId, "userId", 256);
  validateText(input.providerId, "providerId", 100);
  validateText(input.displayName, "displayName", 100);
  validateText(input.apiKey, "apiKey", 4096);
  if (
    input.model !== undefined &&
    input.model !== null &&
    (typeof input.model !== "string" || input.model.length > 200)
  ) {
    throw new Error("Invalid model");
  }
  const priority = input.priority ?? 100;
  if (
    !Number.isInteger(priority) ||
    priority < 0 ||
    priority > 10000
  ) {
    throw new Error("Invalid priority");
  }
  if (!encryptionSecret || encryptionSecret.trim().length === 0) {
    throw new Error("Provider encryption is not configured");
  }
  const encryptedApiKey = await encryptProviderSecret(
    input.apiKey,
    encryptionSecret,
  );
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const keyLast4 = input.apiKey.slice(-4);
  await database
    .prepare(
      `INSERT INTO ai_provider_connections (
        id, user_id, provider_id, display_name, model,
        encrypted_api_key, key_last4, status, priority,
        is_primary, last_test_status, last_tested_at,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'disabled', ?, 0, 'untested', NULL, ?, ?)`,
    )
    .bind(
      id,
      userId,
      input.providerId.trim(),
      input.displayName.trim(),
      input.model?.trim() || null,
      encryptedApiKey,
      keyLast4,
      priority,
      now,
      now,
    )
    .run();
  return {
    id,
    userId,
    providerId: input.providerId.trim(),
    displayName: input.displayName.trim(),
    model: input.model?.trim() || null,
    keyLast4,
    status: "disabled",
    priority,
    isPrimary: false,
    lastTestStatus: "untested",
    lastTestedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}
export async function deleteProviderConnection(
  database: ProviderConnectionDatabase,
  userId: string,
  id: string,
): Promise<boolean> {
  validateText(userId, "userId", 256);
  validateText(id, "id", 100);
  const result = await database
    .prepare(
      `DELETE FROM ai_provider_connections
      WHERE id = ? AND user_id = ?`,
    )
    .bind(id, userId)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}
export async function recordProviderConnectionTest(
  database: ProviderConnectionDatabase,
  userId: string,
  id: string,
  status: ProviderTestStatus,
): Promise<boolean> {
  validateText(userId, "userId", 256);
  validateText(id, "id", 100);
  if (!["untested", "success", "failure"].includes(status)) {
    throw new Error("Invalid test status");
  }
  const now = new Date().toISOString();
  const result = await database
    .prepare(
      `UPDATE ai_provider_connections
      SET last_test_status = ?, last_tested_at = ?, updated_at = ?
      WHERE id = ? AND user_id = ?`,
    )
    .bind(status, now, now, id, userId)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}
export interface UpdateProviderConnectionInput {
  status: "active" | "disabled";
  priority: number;
  isPrimary: boolean;
}
export async function updateProviderConnectionSettings(
  database: ProviderConnectionDatabase,
  userId: string,
  id: string,
  input: UpdateProviderConnectionInput,
): Promise<boolean> {
  validateText(userId, "userId", 256);
  validateText(id, "id", 100);
  if (!["active", "disabled"].includes(input.status)) {
    throw new Error("Invalid provider status");
  }
  if (
    !Number.isInteger(input.priority) ||
    input.priority < 0 ||
    input.priority > 10000
  ) {
    throw new Error("Invalid provider priority");
  }
  if (typeof input.isPrimary !== "boolean") {
    throw new Error("Invalid primary setting");
  }
  if (input.status === "disabled" && input.isPrimary) {
    throw new Error("A disabled provider cannot be primary");
  }
  const existing = await database
    .prepare(
      `SELECT provider_id, last_test_status
      FROM ai_provider_connections
      WHERE id = ? AND user_id = ?
      LIMIT 1`,
    )
    .bind(id, userId)
    .all<{
      provider_id: string;
      last_test_status: ProviderTestStatus;
    }>();
  const provider = existing.results[0];
  if (!provider) {
    return false;
  }
  if (input.isPrimary && provider.provider_id === "tavily") {
    throw new Error(
      "Tavily is a search provider and cannot be the primary AI provider",
    );
  }
  if (
    input.status === "active" &&
    provider.last_test_status !== "success"
  ) {
    throw new Error(
      "Provider must pass its connection test before activation",
    );
  }
  const now = new Date().toISOString();
  if (input.isPrimary) {
    await database
      .prepare(
        `UPDATE ai_provider_connections
        SET is_primary = 0, updated_at = ?
        WHERE user_id = ? AND is_primary = 1`,
      )
      .bind(now, userId)
      .run();
  }
  const result = await database
    .prepare(
      `UPDATE ai_provider_connections
      SET status = ?, priority = ?, is_primary = ?, updated_at = ?
      WHERE id = ? AND user_id = ?`,
    )
    .bind(
      input.status,
      input.priority,
      input.isPrimary ? 1 : 0,
      now,
      id,
      userId,
    )
    .run();
  return (result.meta?.changes ?? 0) > 0;
}