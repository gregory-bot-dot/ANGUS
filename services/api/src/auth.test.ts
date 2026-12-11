
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authenticateRequest } from "./auth.js";
import { verifyFirebaseIdToken } from "../../../packages/security/src/index.js";

vi.mock("../../../packages/security/src/index.js", () => ({
  verifyFirebaseIdToken: vi.fn(),
}));

const mockedVerify = vi.mocked(verifyFirebaseIdToken);

const env = {
  ANGUS_FIREBASE_PROJECT_ID: "angus-project",
};

describe("ANGUS API authentication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("accepte un jeton Bearer valide", async () => {
    mockedVerify.mockResolvedValue({
      userId: "user-001",
      issuer: "https://securetoken.google.com/angus-project",
      authenticatedAt: "2026-12-11T00:00:00.000Z",
    });

    const request = new Request("https://angus.local/api/v1/requests", {
      headers: {
        Authorization: "Bearer valid-token",
      },
    });

    const identity = await authenticateRequest(request, env);

    expect(identity?.userId).toBe("user-001");
    expect(mockedVerify).toHaveBeenCalledWith(
      "valid-token",
      "angus-project"
    );
  });

  it("refuse un jeton absent", async () => {
    const request = new Request("https://angus.local/api/v1/requests");

    const identity = await authenticateRequest(request, env);

    expect(identity).toBeNull();
    expect(mockedVerify).not.toHaveBeenCalled();
  });

  it("refuse un format d'autorisation incorrect", async () => {
    const request = new Request("https://angus.local/api/v1/requests", {
      headers: {
        Authorization: "Basic invalid-token",
      },
    });

    const identity = await authenticateRequest(request, env);

    expect(identity).toBeNull();
    expect(mockedVerify).not.toHaveBeenCalled();
  });

  it("refuse un identifiant de projet absent", async () => {
    const request = new Request("https://angus.local/api/v1/requests", {
      headers: {
        Authorization: "Bearer valid-token",
      },
    });

    const identity = await authenticateRequest(request, {
      ANGUS_FIREBASE_PROJECT_ID: "",
    });

    expect(identity).toBeNull();
    expect(mockedVerify).not.toHaveBeenCalled();
  });

  it("refuse un jeton rejeté par Firebase", async () => {
    mockedVerify.mockRejectedValue(
      new Error("Invalid token")
    );

    const request = new Request("https://angus.local/api/v1/requests", {
      headers: {
        Authorization: "Bearer invalid-token",
      },
    });

    const identity = await authenticateRequest(request, env);

    expect(identity).toBeNull();
  });
});
