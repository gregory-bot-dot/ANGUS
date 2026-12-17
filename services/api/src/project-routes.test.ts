
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  getProject: vi.fn(),
  listProjects: vi.fn(),
  saveProject: vi.fn(),
  updateProject: vi.fn(),
}));

vi.mock("./auth.js", () => ({
  authenticateRequest: mocks.authenticateRequest,
}));

vi.mock("./context.js", () => ({
  buildAuthenticatedContext: mocks.buildAuthenticatedContext,
}));

vi.mock("./project-store.js", () => ({
  getProject: mocks.getProject,
  listProjects: mocks.listProjects,
  saveProject: mocks.saveProject,
  updateProject: mocks.updateProject,
}));

import { handleProjectRequest } from "./project-routes.js";

const identity = {
  userId: "user-verified",
  issuer: "firebase",
  authenticatedAt: "2026-12-17T10:00:00.000Z",
};

const project = {
  id: "project-001",
  userId: "user-verified",
  name: "Family Hub",
  description: "Assistant familial",
  status: "active",
  createdAt: "2026-12-17T10:00:00.000Z",
  updatedAt: "2026-12-17T10:00:00.000Z",
};

const env = {
  ANGUS_FIREBASE_PROJECT_ID: "angus-55e6d",
  DB: {} as never,
} as Parameters<typeof handleProjectRequest>[1];

function createRequest(
  path: string,
  method = "GET",
  body?: unknown
) {
  return new Request(`https://angus.test${path}`, {
    method,
    headers: {
      Authorization: "Bearer test-token",
      ...(body !== undefined
        ? { "Content-Type": "application/json" }
        : {}),
    },
    ...(body !== undefined
      ? { body: JSON.stringify(body) }
      : {}),
  });
}

describe("ANGUS API — Projets", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.authenticateRequest.mockResolvedValue(identity);

    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["read", "modify"],
    });

    mocks.listProjects.mockResolvedValue([project]);
    mocks.getProject.mockResolvedValue(project);
    mocks.saveProject.mockResolvedValue({
      id: project.id,
      status: "saved",
    });
    mocks.updateProject.mockResolvedValue({
      id: project.id,
      status: "updated",
    });
  });

  it("ignore les routes qui ne concernent pas les projets", async () => {
    const response = await handleProjectRequest(
      createRequest("/api/v1/unknown"),
      env
    );

    expect(response).toBeNull();
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
  });

  it("refuse les méthodes non autorisées", async () => {
    const response = await handleProjectRequest(
      createRequest("/api/v1/projects", "DELETE"),
      env
    );

    expect(response?.status).toBe(405);
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
  });

  it("refuse l'accès sans authentification", async () => {
    mocks.authenticateRequest.mockResolvedValue(null);

    const response = await handleProjectRequest(
      createRequest("/api/v1/projects"),
      env
    );

    expect(response?.status).toBe(401);
    expect(mocks.listProjects).not.toHaveBeenCalled();
  });

  it("refuse la consultation sans permission read", async () => {
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["modify"],
    });

    const response = await handleProjectRequest(
      createRequest("/api/v1/projects"),
      env
    );

    expect(response?.status).toBe(403);
    expect(mocks.listProjects).not.toHaveBeenCalled();
  });

  it("refuse la création sans permission modify", async () => {
    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["read"],
    });

    const response = await handleProjectRequest(
      createRequest(
        "/api/v1/projects",
        "POST",
        { name: "Nouveau projet" }
      ),
      env
    );

    expect(response?.status).toBe(403);
    expect(mocks.saveProject).not.toHaveBeenCalled();
  });

  it("signale une indisponibilité du contrôle des permissions", async () => {
    mocks.buildAuthenticatedContext.mockRejectedValue(
      new Error("Database unavailable")
    );

    const response = await handleProjectRequest(
      createRequest("/api/v1/projects"),
      env
    );

    expect(response?.status).toBe(503);
    expect(mocks.listProjects).not.toHaveBeenCalled();
  });

  it("liste les projets de l'utilisateur authentifié", async () => {
    const response = await handleProjectRequest(
      createRequest("/api/v1/projects"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");
    expect(result.projects).toEqual([project]);
    expect(result.metadata.count).toBe(1);

    expect(mocks.listProjects).toHaveBeenCalledWith(
      env.DB,
      "user-verified"
    );
  });

  it("consulte un projet appartenant à l'utilisateur", async () => {
    const response = await handleProjectRequest(
      createRequest("/api/v1/projects/project-001"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.project).toEqual(project);

    expect(mocks.getProject).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      "project-001"
    );
  });

  it("ne permet pas de consulter un projet d'un autre utilisateur", async () => {
    mocks.getProject.mockResolvedValue(null);

    const response = await handleProjectRequest(
      createRequest("/api/v1/projects/project-other"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(404);
    expect(result.code).toBe("NOT_FOUND");
  });

  it("crée un projet avec l'identité authentifiée", async () => {
    const response = await handleProjectRequest(
      createRequest(
        "/api/v1/projects",
        "POST",
        {
          name: "  ANGUS  ",
          description: "Mon assistant personnel",
          userId: "attacker-user",
        }
      ),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(201);
    expect(result.status).toBe("success");
    expect(result.project.name).toBe("ANGUS");
    expect(result.project.userId).toBe("user-verified");
    expect(result.project.status).toBe("active");

    expect(mocks.saveProject).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      expect.objectContaining({
        name: "ANGUS",
        userId: "user-verified",
      })
    );
  });

  it("refuse un nom de projet vide", async () => {
    const response = await handleProjectRequest(
      createRequest(
        "/api/v1/projects",
        "POST",
        { name: "   " }
      ),
      env
    );

    expect(response?.status).toBe(400);
    expect(mocks.saveProject).not.toHaveBeenCalled();
  });

  it("refuse un corps JSON invalide", async () => {
    const response = await handleProjectRequest(
      new Request("https://angus.test/api/v1/projects", {
        method: "POST",
        headers: {
          Authorization: "Bearer test-token",
          "Content-Type": "application/json",
        },
        body: "{invalid-json",
      }),
      env
    );

    expect(response?.status).toBe(400);
    expect(mocks.saveProject).not.toHaveBeenCalled();
  });

  it("met à jour un projet existant", async () => {
    const response = await handleProjectRequest(
      createRequest(
        "/api/v1/projects/project-001",
        "PUT",
        {
          name: "Family Hub amélioré",
          description: "Nouvelle description",
          status: "paused",
        }
      ),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(200);
    expect(result.status).toBe("success");

    expect(mocks.updateProject).toHaveBeenCalledWith(
      env.DB,
      "user-verified",
      expect.objectContaining({
        id: "project-001",
        userId: "user-verified",
        name: "Family Hub amélioré",
        description: "Nouvelle description",
        status: "paused",
      })
    );
  });

  it("refuse un statut de projet invalide", async () => {
    const response = await handleProjectRequest(
      createRequest(
        "/api/v1/projects/project-001",
        "PUT",
        {
          name: "Family Hub",
          status: "unknown",
        }
      ),
      env
    );

    expect(response?.status).toBe(400);
    expect(mocks.updateProject).not.toHaveBeenCalled();
  });

  it("signale une indisponibilité du stockage", async () => {
    mocks.listProjects.mockRejectedValue(
      new Error("D1 unavailable")
    );

    const response = await handleProjectRequest(
      createRequest("/api/v1/projects"),
      env
    );

    const result = await response?.json();

    expect(response?.status).toBe(503);
    expect(result.code).toBe("PROJECT_STORAGE_UNAVAILABLE");
  });
});
