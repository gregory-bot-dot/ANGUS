import { describe, expect, it, vi } from "vitest";
import {
  deleteProviderConnection,
  listProviderConnections,
  recordProviderConnectionTest,
  saveProviderConnection,
  type ProviderConnectionDatabase,
} from "./provider-connection-store.js";
function createDatabase() {
  const calls: Array<{
    query: string;
    values: unknown[];
  }> = [];
  const database: ProviderConnectionDatabase = {
    prepare(query: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async all<T>() {
              return {
                results: [
                  {
                    id: "connection-1",
                    user_id: "user-1",
                    provider_id: "groq",
                    display_name: "Groq",
                    model: "test-model",
                    key_last4: "1234",
                    status: "disabled",
                    priority: 100,
                    is_primary: 0,
                    last_test_status: "untested",
                    last_tested_at: null,
                    created_at: "2026-12-18T10:00:00.000Z",
                    updated_at: "2026-12-18T10:00:00.000Z",
                    encrypted_api_key: "SECRET_SHOULD_NOT_APPEAR",
                  },
                ] as T[],
              };
            },
            async run() {
              calls.push({ query, values });
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
  return { database, calls };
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
  it("limite la suppression à l'utilisateur propriétaire", async () => {
    const { database, calls } = createDatabase();
    const deleted = await deleteProviderConnection(
      database,
      "user-1",
      "connection-1",
    );
    expect(deleted).toBe(true);
    expect(calls[0].query).toContain("WHERE id = ? AND user_id = ?");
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
});