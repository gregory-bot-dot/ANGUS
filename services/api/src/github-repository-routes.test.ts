import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  listInstallationRepositories: vi.fn(),
}));

vi.mock("./auth.js", () => ({
  authenticateRequest: mocks.authenticateRequest,
}));

vi.mock("./context.js", () => ({
  buildAuthenticatedContext: mocks.buildAuthenticatedContext,
}));

vi.mock("./github-repositories.js", () => ({
  listInstallationRepositories:
    mocks.listInstallationRepositories,
}));

import {
  handleGitHubRepositoryRequest,
} from "./github-repository-routes.js";

const identity = {
  userId: "user-verified",
  issuer: "firebase",
  authenticatedAt: "2026-12-17T10:00:00.000Z",
};

const repositories = [
  {
    id: 42,
    name: "Family-Hub",
    fullName: "gregory-bot-dot/Family-Hub",
    description: "Assistant familial",
    private: true,
    archived: false,
    disabled: false,
    htmlUrl: "https://github.com/gregory-bot-dot/Family-Hub",
    defaultBranch: "main",
    updatedAt: "2026-12-17T10:00:00Z",
  },
];

const env = {
  ANGUS_FIREBASE_PROJECT_ID: "angus-55e6d",
  GITHUB_APP_ID: "123456",
  GITHUB_INSTALLATION_ID: "987654",
  GITHUB_APP_PRIVATE_KEY: "test-key",
  DB: {} as never,
} as Parameters<typeof handleGitHubRepositoryRequest>[1];

function createRequest(
  path = "/api/v1/github/repositories",
  method = "GET"
) {
  return new Request(`https://angus.test${path}`, {
    method,
    headers: {
      Authorization: "Bearer test-token",
    },
  });
}

describe("ANGUS API — Découverte GitHub", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.authenticateRequest.mockResolvedValue(identity);

    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["read"],
    });

    mocks.listInstallationRepositories.mockResolvedValue(
      repositories
    );
  });

  it("ignore les routes qui ne concernent pas GitHub", async () => {
    const response = await handleGitHubRepositoryRequest(
      createRequest("/api/v1/unknown"),
      env
    );

    expect(response).toBeNull();
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
  });

  it("refuse les méthodes non autorisées", async () => {
    const response = await handleGitHubRepositoryRequest(
      createRequest(
        "/api/v1/github/repositories",
        "POST"
      ),
      env
    );

    expect(response?.status).toBe(405);
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
  });

  it("refuse l'accès sans authentification", async () => {
    mocks.authenticateRequest.mockResolvedValue(null);

    const response = await handleGitHubRepositoryRequest(
      createRequest(),
      env
    );

    expect(response?.status).toBe(401);
    expect(mocks.listInstallationRepositories)
      .not.toHaveBeenCalled();
  });

  it("refuse l'accès sans permission read", async () => {
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["modify"],
    });

    const response = await handleGitHubRepositoryRequest(
      createRequest(),
      env
    );

    expect(response?.status).toBe(403);
    expect(mocks.listInstallationRepositories)
      .not.toHaveBeenCalled();
  });

  it("signale une indisponibilité du contrôle des permissions", async () => {
    mocks.buildAuthenticatedContext.mockRejectedValue(
      new Error("Database unavailable")
    );

    const response = await handleGitHubRepositoryRequest(
      createRequest(),
      env
    );

    expect(response?.status).toBe(503);
    expect(mocks.listInstallationRepositories)
      .not.toHaveBeenCalled();
  });

  it("retourne les dépôts accessibles en lecture seule", async () => {
    const response = await handleGitHubRepositoryRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");
    expect(result.repositories).toEqual(repositories);
    expect(result.metadata).toEqual({
      count: 1,
      source: "github_app_installation",
      readOnly: true,
    });

    expect(mocks.listInstallationRepositories)
      .toHaveBeenCalledWith(env);
  });

  it("masque les erreurs internes GitHub", async () => {
    mocks.listInstallationRepositories.mockRejectedValue(
      new Error("Private key or token leaked")
    );

    const response = await handleGitHubRepositoryRequest(
      createRequest(),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(502);
    expect(result.code).toBe(
      "GITHUB_DISCOVERY_UNAVAILABLE"
    );
    expect(JSON.stringify(result)).not.toContain(
      "Private key"
    );
  });
});