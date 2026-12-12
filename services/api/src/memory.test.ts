
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listMemories,
  saveMemory,
  archiveMemory,
  type MemoryDatabase,
} from "./memory.js";

const statement = {
  bind: vi.fn(),
  all: vi.fn(),
  run: vi.fn(),
};

const database = {
  prepare: vi.fn(() => statement),
} as unknown as MemoryDatabase;

describe("ANGUS MEMORY", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    statement.bind.mockReturnValue(statement);
  });

  it("liste uniquement les souvenirs de l'utilisateur demandé", async () => {
    const memories = [
      {
        id: "memory-001",
        category: "preference",
        title: "Préférence",
        content: "Réponse concise",
        source: "user_confirmed",
        created_at: "2026-12-12",
        updated_at: "2026-12-12",
      },
    ];

    statement.all.mockResolvedValue({ results: memories });

    const result = await listMemories(database, "user-001");

    expect(result).toEqual(memories);
    expect(statement.bind).toHaveBeenCalledWith("user-001");
    expect(database.prepare).toHaveBeenCalledWith(
      expect.stringContaining("WHERE user_id = ?")
    );
  });

  it("refuse un identifiant utilisateur vide", async () => {
    await expect(
      listMemories(database, " ")
    ).rejects.toThrow("Identifiant utilisateur invalide.");
  });

  it("enregistre un souvenir validé", async () => {
    statement.run.mockResolvedValue({ meta: { changes: 1 } });

    const result = await saveMemory(
      database,
      "user-001",
      "preference",
      "Style de réponse",
      "Réponses courtes",
      "user_confirmed"
    );

    expect(result.status).toBe("saved");
    expect(statement.bind).toHaveBeenCalledWith(
      expect.any(String),
      "user-001",
      "preference",
      "Style de réponse",
      "Réponses courtes",
      "user_confirmed"
    );
  });

  it("refuse une catégorie inconnue", async () => {
    await expect(
      saveMemory(
        database,
        "user-001",
        "invalid" as never,
        "Titre",
        "Contenu",
        "user_confirmed"
      )
    ).rejects.toThrow("Catégorie de mémoire invalide.");

    expect(database.prepare).not.toHaveBeenCalled();
  });

  it("archive un souvenir appartenant à l'utilisateur", async () => {
    statement.run.mockResolvedValue({ meta: { changes: 1 } });

    const result = await archiveMemory(
      database,
      "user-001",
      "memory-001"
    );

    expect(result.status).toBe("archived");
    expect(statement.bind).toHaveBeenCalledWith(
      "memory-001",
      "user-001"
    );
  });

  it("ne trouve pas un souvenir qui n'appartient pas à l'utilisateur", async () => {
    statement.run.mockResolvedValue({ meta: { changes: 0 } });

    const result = await archiveMemory(
      database,
      "user-002",
      "memory-001"
    );

    expect(result.status).toBe("not_found");
    expect(statement.bind).toHaveBeenCalledWith(
      "memory-001",
      "user-002"
    );
  });
});
