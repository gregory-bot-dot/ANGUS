
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  saveMission,
  getMission,
  listMissions,
  updateMission,
  type MissionDatabase,
} from "./mission-store.js";
import type { Mission } from "../../../packages/contracts/src/index.js";

const statement = {
  bind: vi.fn(),
  all: vi.fn(),
  run: vi.fn(),
};

const database = {
  prepare: vi.fn(() => statement),
} as unknown as MissionDatabase;

function createMission(userId = "user-001"): Mission {
  return {
    id: "mission-001",
    userId,
    title: "Mission de test",
    objective: "Tester le stockage durable",
    status: "planned",
    steps: [],
    createdAt: "2026-12-13T10:00:00.000Z",
    updatedAt: "2026-12-13T10:00:00.000Z",
  };
}

describe("ANGUS MISSION STORE", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    statement.bind.mockReturnValue(statement);
  });

  it("enregistre une mission sans projet", async () => {
    statement.run.mockResolvedValue({ meta: { changes: 1 } });

    const mission = createMission();

    const result = await saveMission(database, "user-001", mission);

    expect(result).toEqual({
      id: "mission-001",
      status: "saved",
    });

    expect(statement.bind).toHaveBeenCalledWith(
      "mission-001",
      "user-001",
      null,
      "Mission de test",
      "Tester le stockage durable",
      "planned",
      JSON.stringify(mission),
      mission.createdAt,
      mission.updatedAt,
      null
    );
  });

  it("refuse une mission appartenant à un autre utilisateur", async () => {
    await expect(
      saveMission(database, "user-001", createMission("user-002"))
    ).rejects.toThrow(
      "La mission n'appartient pas à cet utilisateur."
    );

    expect(database.prepare).not.toHaveBeenCalled();
  });

  it("enregistre une mission liée à un projet du même utilisateur", async () => {
    const mission = {
      ...createMission(),
      projectId: "project-001",
    };

    statement.all.mockResolvedValue({
      results: [{ id: "project-001" }],
    });
    statement.run.mockResolvedValue({ meta: { changes: 1 } });

    const result = await saveMission(database, "user-001", mission);

    expect(result.status).toBe("saved");
    expect(statement.bind).toHaveBeenCalledWith(
      "project-001",
      "user-001"
    );
    expect(statement.bind).toHaveBeenCalledWith(
      "mission-001",
      "user-001",
      "project-001",
      "Mission de test",
      "Tester le stockage durable",
      "planned",
      JSON.stringify(mission),
      mission.createdAt,
      mission.updatedAt,
      null
    );
  });

  it("refuse un projet inexistant ou appartenant à un autre utilisateur", async () => {
    const mission = {
      ...createMission(),
      projectId: "project-foreign",
    };

    statement.all.mockResolvedValue({ results: [] });

    await expect(
      saveMission(database, "user-001", mission)
    ).rejects.toThrow(
      "Le projet n'existe pas ou n'appartient pas à cet utilisateur."
    );

    expect(statement.run).not.toHaveBeenCalled();
  });

  it("retrouve une mission avec son propriétaire", async () => {
    const mission = createMission();

    statement.all.mockResolvedValue({
      results: [{
        mission_data: JSON.stringify(mission),
        project_id: null,
      }],
    });

    const result = await getMission(
      database,
      "user-001",
      "mission-001"
    );

    expect(result).toEqual(mission);
    expect(statement.bind).toHaveBeenCalledWith(
      "mission-001",
      "user-001"
    );
  });

  it("restitue le projet associé à une mission", async () => {
    const mission = createMission();

    statement.all.mockResolvedValue({
      results: [{
        mission_data: JSON.stringify(mission),
        project_id: "project-001",
      }],
    });

    const result = await getMission(
      database,
      "user-001",
      "mission-001"
    );

    expect(result?.projectId).toBe("project-001");
  });

  it("ne retrouve pas une mission appartenant à un autre utilisateur", async () => {
    statement.all.mockResolvedValue({ results: [] });

    const result = await getMission(
      database,
      "user-002",
      "mission-001"
    );

    expect(result).toBeNull();
    expect(statement.bind).toHaveBeenCalledWith(
      "mission-001",
      "user-002"
    );
  });

  it("liste uniquement les missions de l'utilisateur", async () => {
    const missions = [
      createMission(),
      {
        ...createMission(),
        id: "mission-002",
        title: "Deuxième mission",
      },
    ];

    statement.all.mockResolvedValue({
      results: missions.map((mission) => ({
        mission_data: JSON.stringify(mission),
        project_id: null,
      })),
    });

    const result = await listMissions(database, "user-001");

    expect(result).toEqual(missions);
    expect(statement.bind).toHaveBeenCalledWith("user-001");
    expect(database.prepare).toHaveBeenCalledWith(
      expect.stringContaining("WHERE user_id = ?")
    );
  });

  it("filtre les missions par projet", async () => {
    const mission = {
      ...createMission(),
      projectId: "project-001",
    };

    statement.all.mockResolvedValue({
      results: [{
        mission_data: JSON.stringify(mission),
        project_id: "project-001",
      }],
    });

    const result = await listMissions(
      database,
      "user-001",
      "project-001"
    );

    expect(result).toEqual([mission]);
    expect(statement.bind).toHaveBeenCalledWith(
      "user-001",
      "project-001"
    );
    expect(database.prepare).toHaveBeenCalledWith(
      expect.stringContaining("AND project_id = ?")
    );
  });

  it("met à jour une mission appartenant à l'utilisateur", async () => {
    statement.run.mockResolvedValue({ meta: { changes: 1 } });

    const mission = {
      ...createMission(),
      status: "completed" as const,
      completedAt: "2026-12-13T11:00:00.000Z",
      updatedAt: "2026-12-13T11:00:00.000Z",
    };

    const result = await updateMission(
      database,
      "user-001",
      mission
    );

    expect(result).toEqual({ status: "updated" });
    expect(statement.bind).toHaveBeenCalledWith(
      null,
      mission.title,
      mission.objective,
      mission.status,
      JSON.stringify(mission),
      mission.updatedAt,
      mission.completedAt,
      mission.id,
      "user-001"
    );
  });

  it("refuse de rattacher une mission à un projet non autorisé lors d'une mise à jour", async () => {
    const mission = {
      ...createMission(),
      projectId: "project-foreign",
    };

    statement.all.mockResolvedValue({ results: [] });

    await expect(
      updateMission(database, "user-001", mission)
    ).rejects.toThrow(
      "Le projet n'existe pas ou n'appartient pas à cet utilisateur."
    );

    expect(statement.run).not.toHaveBeenCalled();
  });

  it("ne met pas à jour une mission inexistante", async () => {
    statement.run.mockResolvedValue({ meta: { changes: 0 } });

    const result = await updateMission(
      database,
      "user-002",
      createMission("user-002")
    );

    expect(result).toEqual({ status: "not_found" });
    expect(statement.bind).toHaveBeenCalledWith(
      null,
      "Mission de test",
      "Tester le stockage durable",
      "planned",
      expect.any(String),
      expect.any(String),
      null,
      "mission-001",
      "user-002"
    );
  });

  it("refuse un identifiant utilisateur vide", async () => {
    await expect(
      listMissions(database, " ")
    ).rejects.toThrow("Identifiant utilisateur invalide.");
  });

  it("refuse les données de mission corrompues", async () => {
    statement.all.mockResolvedValue({
      results: [{ mission_data: "{invalid-json", project_id: null }],
    });

    await expect(
      getMission(database, "user-001", "mission-001")
    ).rejects.toThrow("Données de mission corrompues.");
  });
});
