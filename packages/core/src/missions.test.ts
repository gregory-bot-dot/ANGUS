
import { describe, expect, it } from "vitest";
import { SkillRegistry } from "../../skills/src/registry.js";
import { ToolRegistry } from "../../tools/src/registry.js";
import type { AuthenticatedContext } from "../../contracts/src/index.js";
import {
  createMissionPlan,
  type MissionPlanInput,
} from "./missions.js";

const createContext = (
  permissions: AuthenticatedContext["permissions"] = [
    "read",
    "prepare",
    "modify",
    "sensitive",
  ]
): AuthenticatedContext => ({
  identity: {
    userId: "user-123",
    issuer: "https://angus.test",
    authenticatedAt: "2026-12-13T10:00:00.000Z",
  },
  permissions,
});

const createRegistries = () => {
  const skills = new SkillRegistry();
  const tools = new ToolRegistry();

  skills.register({
    id: "research-helper",
    name: "Recherche",
    description: "Effectue une recherche.",
    version: "1.0.0",
    instructions: "Recherche des informations.",
    tools: ["research.read"],
    permissions: ["read"],
    tags: ["research"],
  });

  tools.register({
    id: "research.read",
    name: "Lire",
    description: "Consulte des informations.",
    requiredPermissions: ["read"],
    inputSchema: {},
  });

  return { skills, tools };
};

const createInput = (
  overrides: Partial<MissionPlanInput> = {}
): MissionPlanInput => ({
  id: "mission-001",
  title: "Organiser un projet",
  objective: "Préparer les différentes étapes du projet.",
  createdAt: "2026-12-13T10:00:00.000Z",
  steps: [
    {
      id: "step-1",
      title: "Rechercher",
      description: "Collecter les informations.",
      skillIds: ["research-helper"],
      toolIds: ["research.read"],
      dependsOn: [],
    },
  ],
  ...overrides,
});

describe("ANGUS CORE — Missions", () => {
  it("crée une mission valide liée à son utilisateur", () => {
    const { skills, tools } = createRegistries();

    const mission = createMissionPlan(
      createInput(),
      createContext(),
      skills,
      tools
    );

    expect(mission.userId).toBe("user-123");
    expect(mission.status).toBe("planned");
    expect(mission.steps[0].status).toBe("ready");
    expect(mission.steps[0].missionId).toBe(mission.id);
  });

  it("nettoie les espaces du titre et de l'objectif", () => {
    const { skills, tools } = createRegistries();

    const mission = createMissionPlan(
      createInput({
        title: "  Mon projet  ",
        objective: "  Objectif détaillé  ",
      }),
      createContext(),
      skills,
      tools
    );

    expect(mission.title).toBe("Mon projet");
    expect(mission.objective).toBe("Objectif détaillé");
  });

  it("place une étape dépendante en attente", () => {
    const { skills, tools } = createRegistries();

    const input = createInput({
      steps: [
        ...createInput().steps,
        {
          id: "step-2",
          title: "Préparer",
          description: "Préparer le résultat.",
          skillIds: ["research-helper"],
          toolIds: ["research.read"],
          dependsOn: ["step-1"],
        },
      ],
    });

    const mission = createMissionPlan(
      input,
      createContext(),
      skills,
      tools
    );

    expect(mission.steps[0].status).toBe("ready");
    expect(mission.steps[1].status).toBe("pending");
  });

  it("refuse un contexte non authentifié", () => {
    const { skills, tools } = createRegistries();

    expect(() =>
      createMissionPlan(
        createInput(),
        {} as AuthenticatedContext,
        skills,
        tools
      )
    ).toThrow("Contexte authentifié invalide.");
  });

  it("refuse une mission sans étape", () => {
    const { skills, tools } = createRegistries();

    expect(() =>
      createMissionPlan(
        createInput({ steps: [] }),
        createContext(),
        skills,
        tools
      )
    ).toThrow("au moins une étape");
  });

  it("refuse les identifiants d'étapes en double", () => {
    const { skills, tools } = createRegistries();
    const step = createInput().steps[0];

    expect(() =>
      createMissionPlan(
        createInput({ steps: [step, { ...step }] }),
        createContext(),
        skills,
        tools
      )
    ).toThrow("dupliqués");
  });

  it("refuse une dépendance inconnue", () => {
    const { skills, tools } = createRegistries();

    expect(() =>
      createMissionPlan(
        createInput({
          steps: [
            {
              ...createInput().steps[0],
              dependsOn: ["missing-step"],
            },
          ],
        }),
        createContext(),
        skills,
        tools
      )
    ).toThrow("Dépendance invalide");
  });

  it("détecte les dépendances circulaires", () => {
    const { skills, tools } = createRegistries();

    expect(() =>
      createMissionPlan(
        createInput({
          steps: [
            {
              ...createInput().steps[0],
              dependsOn: ["step-2"],
            },
            {
              id: "step-2",
              title: "Deuxième étape",
              description: "Deuxième travail.",
              skillIds: ["research-helper"],
              toolIds: ["research.read"],
              dependsOn: ["step-1"],
            },
          ],
        }),
        createContext(),
        skills,
        tools
      )
    ).toThrow("Cycle détecté");
  });

  it("refuse une compétence inconnue", () => {
    const { skills, tools } = createRegistries();

    expect(() =>
      createMissionPlan(
        createInput({
          steps: [
            {
              ...createInput().steps[0],
              skillIds: ["unknown-skill"],
            },
          ],
        }),
        createContext(),
        skills,
        tools
      )
    ).toThrow("Compétence inconnue");
  });

  it("refuse un outil non déclaré par les compétences", () => {
    const { skills, tools } = createRegistries();

    expect(() =>
      createMissionPlan(
        createInput({
          steps: [
            {
              ...createInput().steps[0],
              toolIds: ["other.tool"],
            },
          ],
        }),
        createContext(),
        skills,
        tools
      )
    ).toThrow("Outil non déclaré");
  });

  it("refuse une permission non accordée", () => {
    const { skills, tools } = createRegistries();

    expect(() =>
      createMissionPlan(
        createInput(),
        createContext([]),
        skills,
        tools
      )
    ).toThrow("Permission insuffisante");
  });

  it("exige une approbation pour un outil de modification", () => {
    const { skills, tools } = createRegistries();

    skills.register({
      id: "calendar-helper",
      name: "Calendrier",
      description: "Gère le calendrier.",
      version: "1.0.0",
      instructions: "Prépare les modifications.",
      tools: ["calendar.modify"],
      permissions: ["modify"],
      tags: ["calendar"],
    });

    tools.register({
      id: "calendar.modify",
      name: "Modifier",
      description: "Modifie le calendrier.",
      requiredPermissions: ["modify"],
      inputSchema: {},
    });

    const mission = createMissionPlan(
      createInput({
        steps: [
          {
            id: "step-1",
            title: "Modifier",
            description: "Préparer une modification.",
            skillIds: ["calendar-helper"],
            toolIds: ["calendar.modify"],
            dependsOn: [],
          },
        ],
      }),
      createContext(),
      skills,
      tools
    );

    expect(mission.status).toBe("awaiting_approval");
    expect(mission.steps[0].status).toBe("awaiting_approval");
  });

  it("normalise la date de création", () => {
    const { skills, tools } = createRegistries();

    const mission = createMissionPlan(
      createInput({
        createdAt: "2026-12-13T11:00:00+01:00",
      }),
      createContext(),
      skills,
      tools
    );

    expect(mission.createdAt).toBe(
      "2026-12-13T10:00:00.000Z"
    );
  });

  it("refuse une date invalide", () => {
    const { skills, tools } = createRegistries();

    expect(() =>
      createMissionPlan(
        createInput({ createdAt: "date-invalide" }),
        createContext(),
        skills,
        tools
      )
    ).toThrow("Informations de mission invalides");
  });
});
