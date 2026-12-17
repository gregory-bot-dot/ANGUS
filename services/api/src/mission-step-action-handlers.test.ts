
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ActionHandlerRegistry } from "./action-handler-registry.js";
import {
  registerMissionStepActionHandlers,
} from "./mission-step-action-handlers.js";
import {
  transitionMissionStep,
  type MissionStepDatabase,
} from "./mission-step-store.js";

vi.mock("./mission-step-store.js", () => ({
  transitionMissionStep: vi.fn(),
}));

const mockedTransition = vi.mocked(transitionMissionStep);

const database = {} as MissionStepDatabase;

function createRegistry(): ActionHandlerRegistry {
  const registry = new ActionHandlerRegistry();
  registerMissionStepActionHandlers(registry, database);
  return registry;
}

const context = {
  userId: "user-verified",
  permissions: ["read", "modify"] as const,
};

describe("ANGUS — Gestionnaires des étapes de mission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enregistre les quatre actions", () => {
    const registry = createRegistry();

    expect(registry.has("mission.step.start")).toBe(true);
    expect(registry.has("mission.step.retry")).toBe(true);
    expect(registry.has("mission.step.complete")).toBe(true);
    expect(registry.has("mission.step.fail")).toBe(true);
    expect(registry.size).toBe(4);
  });

  it("démarre une étape avec l'identité authentifiée", async () => {
    const registry = createRegistry();

    mockedTransition.mockResolvedValue({
      status: "updated",
      stepStatus: "running",
    });

    const result = await registry.execute(
      "mission.step.start",
      {
        missionId: "mission-001",
        stepId: "step-001",
      },
      context
    );

    expect(mockedTransition).toHaveBeenCalledWith(
      database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-verified",
        transition: "start",
      }
    );

    expect(result).toEqual({
      status: "updated",
      missionId: "mission-001",
      stepId: "step-001",
      stepStatus: "running",
    });
  });

  it("reprend une étape échouée après approbation", async () => {
    const registry = createRegistry();

    mockedTransition.mockResolvedValue({
      status: "updated",
      stepStatus: "running",
    });

    const result = await registry.execute(
      "mission.step.retry",
      {
        missionId: "mission-001",
        stepId: "step-001",
      },
      context
    );

    expect(mockedTransition).toHaveBeenCalledWith(
      database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-verified",
        transition: "retry",
      }
    );

    expect(result).toEqual({
      status: "updated",
      missionId: "mission-001",
      stepId: "step-001",
      stepStatus: "running",
    });
  });

  it("termine une étape et transmet son résultat", async () => {
    const registry = createRegistry();
    const stepResult = { summary: "Travail terminé" };

    mockedTransition.mockResolvedValue({
      status: "updated",
      stepStatus: "completed",
    });

    await registry.execute(
      "mission.step.complete",
      {
        missionId: "mission-001",
        stepId: "step-001",
        result: stepResult,
      },
      context
    );

    expect(mockedTransition).toHaveBeenCalledWith(
      database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-verified",
        transition: "complete",
        result: stepResult,
      }
    );
  });

  it("enregistre l'échec avec son motif", async () => {
    const registry = createRegistry();

    mockedTransition.mockResolvedValue({
      status: "updated",
      stepStatus: "failed",
    });

    await registry.execute(
      "mission.step.fail",
      {
        missionId: "mission-001",
        stepId: "step-001",
        error: "Outil indisponible",
      },
      context
    );

    expect(mockedTransition).toHaveBeenCalledWith(
      database,
      {
        missionId: "mission-001",
        stepId: "step-001",
        userId: "user-verified",
        transition: "fail",
        error: "Outil indisponible",
      }
    );
  });

  it("refuse un identifiant de mission invalide", async () => {
    const registry = createRegistry();

    await expect(
      registry.execute(
        "mission.step.start",
        {
          missionId: "",
          stepId: "step-001",
        },
        context
      )
    ).rejects.toThrow("Identifiant missionId invalide.");

    expect(mockedTransition).not.toHaveBeenCalled();
  });

  it("refuse un échec sans motif", async () => {
    const registry = createRegistry();

    await expect(
      registry.execute(
        "mission.step.fail",
        {
          missionId: "mission-001",
          stepId: "step-001",
        },
        context
      )
    ).rejects.toThrow("Motif d'échec invalide.");

    expect(mockedTransition).not.toHaveBeenCalled();
  });

  it("refuse une exécution sans permission modify", async () => {
    const registry = createRegistry();

    await expect(
      registry.execute(
        "mission.step.retry",
        {
          missionId: "mission-001",
          stepId: "step-001",
        },
        {
          userId: "user-verified",
          permissions: ["read"],
        }
      )
    ).rejects.toThrow("Permission insuffisante.");

    expect(mockedTransition).not.toHaveBeenCalled();
  });
});
