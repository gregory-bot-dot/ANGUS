
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import { handleMemoryRequest } from "./memory-routes.js";

vi.mock("./auth.js", () => ({
  authenticateRequest: vi.fn(),
}));

vi.mock("./context.js", () => ({
  buildAuthenticatedContext: vi.fn(),
}));

const mockedAuthenticate = vi.mocked(authenticateRequest);
const mockedContext = vi.mocked(buildAuthenticatedContext);

const identity = {
  userId: "user-001",
  issuer: "https://securetoken.google.com/angus-55e6d",
  authenticatedAt: "2026-12-12T00:00:00.000Z",
};

const database = {
  prepare: vi.fn(() => ({
    bind: vi.fn().mockReturnThis(),
    all: vi.fn().mockResolvedValue({ results: [] }),
    run: vi.fn().mockResolvedValue({ meta: { changes: 1 } }),
  })),
};

const env = {
  ANGUS_FIREBASE_PROJECT_ID: "angus-55e6d",
  DB: database,
};

describe("ANGUS MEMORY API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedAuthenticate.mockResolvedValue(identity);
    mockedContext.mockResolvedValue({
      identity,
      permissions: ["read", "modify"],
    });
  });

  it("refuse l'accès sans authentification", async () => {
    mockedAuthenticate.mockResolvedValue(null);

    const response = await handleMemoryRequest(
      new Request("https://angus.local/api/v1/memory"),
      env
    );

    expect(response?.status).toBe(401);
  });

  it("refuse un enregistrement sans approbation", async () => {
    const response = await handleMemoryRequest(
      new Request("https://angus.local/api/v1/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "personal",
          title: "Test",
          content: "Contenu",
          approved: false,
        }),
      }),
      env
    );

    expect(response?.status).toBe(400);
  });

  it("refuse l'enregistrement sans permission modify", async () => {
    mockedContext.mockResolvedValue({
      identity,
      permissions: ["read"],
    });

    const response = await handleMemoryRequest(
      new Request("https://angus.local/api/v1/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "personal",
          title: "Test",
          content: "Contenu",
          approved: true,
        }),
      }),
      env
    );

    expect(response?.status).toBe(403);
  });

  it("liste les souvenirs de l'utilisateur authentifié", async () => {
    const response = await handleMemoryRequest(
      new Request("https://angus.local/api/v1/memory"),
      env
    );

    expect(response?.status).toBe(200);
    expect(database.prepare).toHaveBeenCalledWith(
      expect.stringContaining("WHERE user_id = ?")
    );
  });

  it("ignore les routes qui ne concernent pas MEMORY", async () => {
    const response = await handleMemoryRequest(
      new Request("https://angus.local/api/v1/unknown"),
      env
    );

    expect(response).toBeNull();
  });
});
