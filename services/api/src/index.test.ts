
import { exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authenticateRequest } from "./auth.js";

vi.mock("./auth.js", () => ({
  authenticateRequest: vi.fn(),
}));

const mockedAuthenticate = vi.mocked(authenticateRequest);

const validIdentity = {
  userId: "user-001",
  issuer: "https://securetoken.google.com/angus-project",
  authenticatedAt: "2026-12-11T00:00:00.000Z",
};

describe("ANGUS API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("répond au contrôle de santé sans authentification", async () => {
    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/health")
    );
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.status).toBe("success");
    expect(data.service).toBe("ANGUS API");
    expect(data.version).toBe("v1");
    expect(mockedAuthenticate).not.toHaveBeenCalled();
  });

  it("refuse une demande sans authentification", async () => {
    mockedAuthenticate.mockResolvedValue(null);

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: "Bonjour ANGUS",
        }),
      })
    );

    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.code).toBe("UNAUTHORIZED");
  });

  it("transmet une demande authentifiée au CORE", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: "Bonjour ANGUS",
        }),
      })
    );

    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.status).toBe("success");
    expect(data.message).toBe(
      "Le CORE ANGUS a bien reçu et validé la demande."
    );
    expect(data.metadata.userId).toBe("user-001");
  });

  it("refuse un message vide", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: "   ",
        }),
      })
    );

    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.code).toBe("INVALID_REQUEST");
  });

  it("refuse un corps JSON invalide", async () => {
    mockedAuthenticate.mockResolvedValue(validIdentity);

    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: "{invalid-json",
      })
    );

    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.code).toBe("INVALID_REQUEST");
  });

  it("refuse une route inconnue", async () => {
    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/unknown")
    );

    const data = await response.json();

    expect(response.status).toBe(404);
    expect(data.code).toBe("NOT_FOUND");
  });

  it("refuse une mauvaise méthode HTTP", async () => {
    const response = await exports.default.fetch(
      new Request("https://angus.local/api/v1/health", {
        method: "POST",
      })
    );

    expect(response.status).toBe(404);
  });
});
