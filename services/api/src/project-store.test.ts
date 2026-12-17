
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  saveProject,
  getProject,
  listProjects,
  updateProject,
  type ProjectDatabase,
} from "./project-store.js";
import type { Project } from "../../../packages/contracts/src/index.js";

const statement = {
  bind: vi.fn(),
  all: vi.fn(),
  run: vi.fn(),
};

const database = {
  prepare: vi.fn(() => statement),
} as unknown as ProjectDatabase;

function createProject(userId = "user-001"): Project {
  return {
    id: "project-001",
    userId,
    name: "Projet de test",
    description: "Tester le stockage des projets",
    status: "active",
    createdAt: "2026-12-17T10:00:00.000Z",
    updatedAt: "2026-12-17T10:00:00.000Z",
  };
}

function createRow(project: Project) {
  return {
    id: project.id,
    user_id: project.userId,
    name: project.name,
    description: project.description,
    status: project.status,
    created_at: project.createdAt,
    updated_at: project.updatedAt,
  };
}

describe("ANGUS PROJECT STORE", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    statement.bind.mockReturnValue(statement);
  });

  it("enregistre un projet", async () => {
    statement.run.mockResolvedValue({ meta: { changes: 1 } });

    const project = createProject();
    const result = await saveProject(database, "user-001", project);

    expect(result).toEqual({
      id: "project-001",
      status: "saved",
    });
    expect(statement.bind).toHaveBeenCalledWith(
      project.id,
      "user-001",
      project.name,
      project.description,
      project.status,
      project.createdAt,
      project.updatedAt
    );
  });

  it("refuse un projet appartenant à un autre utilisateur", async () => {
    await expect(
      saveProject(database, "user-001", createProject("user-002"))
    ).rejects.toThrow("Le projet n'appartient pas à cet utilisateur.");

    expect(database.prepare).not.toHaveBeenCalled();
  });

  it("retrouve un projet appartenant à l'utilisateur", async () => {
    const project = createProject();
    statement.all.mockResolvedValue({
      results: [createRow(project)],
    });

    const result = await getProject(
      database,
      "user-001",
      "project-001"
    );

    expect(result).toEqual(project);
    expect(statement.bind).toHaveBeenCalledWith(
      "project-001",
      "user-001"
    );
  });

  it("ne retrouve pas le projet d'un autre utilisateur", async () => {
    statement.all.mockResolvedValue({ results: [] });

    const result = await getProject(
      database,
      "user-002",
      "project-001"
    );

    expect(result).toBeNull();
    expect(statement.bind).toHaveBeenCalledWith(
      "project-001",
      "user-002"
    );
  });

  it("liste uniquement les projets de l'utilisateur", async () => {
    const projects = [
      createProject(),
      {
        ...createProject(),
        id: "project-002",
        name: "Deuxième projet",
      },
    ];

    statement.all.mockResolvedValue({
      results: projects.map(createRow),
    });

    const result = await listProjects(database, "user-001");

    expect(result).toEqual(projects);
    expect(statement.bind).toHaveBeenCalledWith("user-001");
    expect(database.prepare).toHaveBeenCalledWith(
      expect.stringContaining("WHERE user_id = ?")
    );
  });

  it("refuse une liste de projets illisible", async () => {
    statement.all.mockResolvedValue({});

    await expect(
      listProjects(database, "user-001")
    ).rejects.toThrow("Impossible de lire les projets.");
  });

  it("met à jour un projet appartenant à l'utilisateur", async () => {
    statement.run.mockResolvedValue({ meta: { changes: 1 } });

    const project = {
      ...createProject(),
      name: "Projet modifié",
      updatedAt: "2026-12-17T11:00:00.000Z",
    };

    const result = await updateProject(
      database,
      "user-001",
      project
    );

    expect(result).toEqual({
      id: "project-001",
      status: "updated",
    });
    expect(statement.bind).toHaveBeenCalledWith(
      project.name,
      project.description,
      project.status,
      project.updatedAt,
      project.id,
      "user-001"
    );
  });

  it("ne met pas à jour un projet inexistant ou non autorisé", async () => {
    statement.run.mockResolvedValue({ meta: { changes: 0 } });

    const result = await updateProject(
      database,
      "user-002",
      createProject("user-002")
    );

    expect(result).toEqual({
      id: "project-001",
      status: "not_found",
    });
    expect(statement.bind).toHaveBeenCalledWith(
      "Projet de test",
      "Tester le stockage des projets",
      "active",
      expect.any(String),
      "project-001",
      "user-002"
    );
  });

  it("refuse un identifiant utilisateur vide", async () => {
    await expect(
      listProjects(database, " ")
    ).rejects.toThrow("Identifiant utilisateur invalide.");
  });

  it("refuse un projet avec un statut invalide", async () => {
    const project = {
      ...createProject(),
      status: "unknown" as Project["status"],
    };

    await expect(
      saveProject(database, "user-001", project)
    ).rejects.toThrow("Données de projet invalides.");
  });
});
