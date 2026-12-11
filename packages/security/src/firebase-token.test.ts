
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jwtVerify } from "jose";
import { verifyFirebaseIdToken } from "./firebase-token.js";

vi.mock("jose", () => ({
  createRemoteJWKSet: vi.fn(() => "mock-jwks"),
  jwtVerify: vi.fn(),
}));

const mockedJwtVerify = vi.mocked(jwtVerify);

describe("Firebase token verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("accepte un jeton valide et construit une identité", async () => {
    const authTime = Math.floor(Date.now() / 1000) - 60;

    mockedJwtVerify.mockResolvedValue({
      payload: {
        sub: "user-001",
        auth_time: authTime,
      },
      protectedHeader: {
        alg: "RS256",
      },
    } as never);

    const identity = await verifyFirebaseIdToken(
      "firebase-token",
      "angus-project"
    );

    expect(identity.userId).toBe("user-001");
    expect(identity.issuer).toBe(
      "https://securetoken.google.com/angus-project"
    );
    expect(identity.authenticatedAt).toBe(
      new Date(authTime * 1000).toISOString()
    );

    expect(mockedJwtVerify).toHaveBeenCalledWith(
      "firebase-token",
      "mock-jwks",
      expect.objectContaining({
        algorithms: ["RS256"],
        audience: "angus-project",
        issuer: "https://securetoken.google.com/angus-project",
      })
    );
  });

  it("refuse un jeton vide", async () => {
    await expect(
      verifyFirebaseIdToken("", "angus-project")
    ).rejects.toThrow();

    expect(mockedJwtVerify).not.toHaveBeenCalled();
  });

  it("refuse un identifiant de projet vide", async () => {
    await expect(
      verifyFirebaseIdToken("firebase-token", "")
    ).rejects.toThrow();

    expect(mockedJwtVerify).not.toHaveBeenCalled();
  });

  it("refuse un jeton dont la vérification échoue", async () => {
    mockedJwtVerify.mockRejectedValue(
      new Error("Invalid signature")
    );

    await expect(
      verifyFirebaseIdToken(
        "invalid-token",
        "angus-project"
      )
    ).rejects.toThrow("Invalid signature");
  });

  it("refuse une date d'authentification future", async () => {
    mockedJwtVerify.mockResolvedValue({
      payload: {
        sub: "user-001",
        auth_time: Math.floor(Date.now() / 1000) + 3600,
      },
      protectedHeader: {
        alg: "RS256",
      },
    } as never);

    await expect(
      verifyFirebaseIdToken(
        "firebase-token",
        "angus-project"
      )
    ).rejects.toThrow("Date d'authentification invalide.");
  });

  it("refuse un identifiant utilisateur absent", async () => {
    mockedJwtVerify.mockResolvedValue({
      payload: {
        auth_time: Math.floor(Date.now() / 1000) - 60,
      },
      protectedHeader: {
        alg: "RS256",
      },
    } as never);

    await expect(
      verifyFirebaseIdToken(
        "firebase-token",
        "angus-project"
      )
    ).rejects.toThrow("Identifiant utilisateur invalide.");
  });
});
