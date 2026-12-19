import { describe, expect, it } from "vitest";
import {
  deleteProviderConnection,
  getProviderConnectionSecret,
  listProviderConnections,
  recordProviderConnectionTest,
  saveProviderConnection,
  updateProviderConnectionSettings,
  type ProviderConnectionDatabase,
} from "./provider-connection-store.js";
function createDatabase(
  providerId = "groq",
  lastTestStatus = "untested",
) {
  const calls: Array<{
    query: string;
    values: unknown[];
  }> = [];
  const reads: Array<{
    query: string;
    values: unknown[];
  }> = [];
  let savedSecret: string | null = null;
  let savedId: string | null = null;
  let savedUserId: string | null = null;
  const database: ProviderConnectionDatabase = {
    prepare(query: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async all<T>() {
              reads.push({ query, values });
              if (query.includes("SELECT encrypted_api_key")) {
                const [id, userId] = values;
                if (
                  id === savedId &&
                  userId === savedUserId &&
                  savedSecret
                ) {
                  return {
                    results: [
                      { encrypted_api_key: savedSecret },
                    ] as T[],
                  };
                }
                return { results: [] as T[] };
              }
              if (query.includes("SELECT provider_id")) {
                return {
                  results: [
                    {
                      provider_id: providerId,
                      last_test_status: lastTestStatus,
                    },
                  ] as T[],
                };
              }
              return {
                results: [
                  {
                    id: "connection-1",
                    user_id: "user-1",
                    provider_id: providerId,
                    display_name: providerId,
                    model: "test-model",
                    key_last4: "1234",
                    status: "disabled",
                    priority: 100,
                    is_primary: 0,
                    last_test_status: lastTestStatus,
                    last_tested_at: null,
                    created_at: "2026-12-18T10:00:00.000Z",
                    updated_at: "2026-12-18T10:00:00.000Z",
                  },
                ] as T[],
              };
            },
            async run() {
              calls.push({ query, values });
              if (
                query.includes(
                  "INSERT INTO ai_provider_connections",
                )
              ) {
                savedId = String(values[0]);
                savedUserId = String(values[1]);
                savedSecret = String(values[5]);
              }
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
  return { database, calls, reads };
}
const encryptionSecret = "A".repeat(43);
describe("provider-connection-store", () => {
  it("enregistre une connexion désactivée avec une clé chiffrée", async () => {
    const { database, calls } = createDatabase();
    const connection = await saveProviderConnection(
      database,
      "user-1",
      {
        providerId: "groq",
        displayName: "Groq",
        model: "test-model",
        apiKey: "my-private-api-key-1234",
      },
      encryptionSecret,
    );
    expect(connection.status).toBe("disabled");
    expect(connection.isPrimary).toBe(false);
    expect(connection.lastTestStatus).toBe("untested");
    const encryptedKey = calls[0].values[5];
    expect(typeof encryptedKey).toBe("string");
    expect(encryptedKey).toMatch(/^v1\./);
    expect(encryptedKey).not.toBe("my-private-api-key-1234");
  });
  it("refuse un secret de chiffrement absent", async () => {
    const { database } = createDatabase();
    await expect(
      saveProviderConnection(
        database,
        "user-1",
        {
          providerId: "groq",
          displayName: "Groq",
          apiKey: "private-key",
        },
        "",
      ),
    ).rejects.toThrow("Provider encryption is not configured");
  });
  it("ne renvoie jamais la clé chiffrée dans la liste", async () => {
    const { database } = createDatabase();
    const connections = await listProviderConnections(
      database,
      "user-1",
    );
    expect(connections).toHaveLength(1);
    expect(connections[0].providerId).toBe("groq");
    expect(connections[0]).not.toHaveProperty("encrypted_api_key");
    expect(connections[0]).not.toHaveProperty("encryptedApiKey");
  });
  it("déchiffre la clé uniquement côté serveur pour son propriétaire", async () => {
    const { database, reads } = createDatabase();
    const originalKey = "my-private-api-key-1234";
    const connection = await saveProviderConnection(
      database,
      "user-1",
      {
        providerId: "groq",
        displayName: "Groq",
        apiKey: originalKey,
      },
      encryptionSecret,
    );
    const secret = await getProviderConnectionSecret(
      database,
      "user-1",
      connection.id,
      encryptionSecret,
    );
    expect(secret).toBe(originalKey);
    expect(reads[0].query).toContain(
      "WHERE id = ? AND user_id = ?",
    );
    expect(reads[0].values).toEqual([
      connection.id,
      "user-1",
    ]);
  });
  it("refuse de récupérer la clé d'un autre utilisateur", async () => {
    const { database, reads } = createDatabase();
    const connection = await saveProviderConnection(
      database,
      "user-1",
      {
        providerId: "groq",
        displayName: "Groq",
        apiKey: "my-private-api-key-1234",
      },
      encryptionSecret,
    );
    const secret = await getProviderConnectionSecret(
      database,
      "user-2",
      connection.id,
      encryptionSecret,
    );
    expect(secret).toBeNull();
    expect(reads[0].values).toEqual([
      connection.id,
      "user-2",
    ]);
  });
  it("limite la suppression à l'utilisateur propriétaire", async () => {
    const { database, calls } = createDatabase();
    const deleted = await deleteProviderConnection(
      database,
      "user-1",
      "connection-1",
    );
    expect(deleted).toBe(true);
    expect(calls[0].query).toContain(
      "WHERE id = ? AND user_id = ?",
    );
    expect(calls[0].values).toEqual([
      "connection-1",
      "user-1",
    ]);
  });
  it("enregistre le résultat d'un test de connexion", async () => {
    const { database, calls } = createDatabase();
    const updated = await recordProviderConnectionTest(
      database,
      "user-1",
      "connection-1",
      "success",
    );
    expect(updated).toBe(true);
    expect(calls[0].values[0]).toBe("success");
    expect(calls[0].values[3]).toBe("connection-1");
    expect(calls[0].values[4]).toBe("user-1");
  });
  it("refuse un statut de test invalide", async () => {
    const { database } = createDatabase();
    await expect(
      recordProviderConnectionTest(
        database,
        "user-1",
        "connection-1",
        "invalid" as "success",
      ),
    ).rejects.toThrow("Invalid test status");
  });
  it("interdit à Tavily de devenir le fournisseur principal", async () => {
    const { database, calls } = createDatabase(
      "tavily",
      "success",
    );
    await expect(
      updateProviderConnectionSettings(
        database,
        "user-1",
        "connection-1",
        {
          status: "active",
          priority: 10,
          isPrimary: true,
        },
      ),
    ).rejects.toThrow(
      "Tavily is a search provider and cannot be the primary AI provider",
    );
    expect(
      calls.some((call) =>
        call.query.includes("UPDATE ai_provider_connections"),
      ),
    ).toBe(false);
  });
  it("autorise Tavily actif sans le définir comme fournisseur principal", async () => {
    const { database, calls } = createDatabase(
      "tavily",
      "success",
    );
    const updated = await updateProviderConnectionSettings(
      database,
      "user-1",
      "connection-1",
      {
        status: "active",
        priority: 10,
        isPrimary: false,
      },
    );
    expect(updated).toBe(true);
    const updateCall = calls.find((call) =>
      call.query.includes("SET status = ?, priority = ?, is_primary"),
    );
    expect(updateCall).toBeDefined();
    expect(updateCall?.values).toEqual([
      "active",
      10,
      0,
      expect.any(String),
      "connection-1",
      "user-1",
    ]);
  });
});