
import { describe, expect, it } from "vitest";
import {
  processRequest,
  prepareMission,
  prepareMissionWithAgents,
} from "./index.js";
import type { CoreRequest } from "../../contracts/src/index.js";
import {
  getAvailableSkills,
  getSkillsForMessage,
} from "./skills.js";

const validRequest: CoreRequest = {
  requestId: "test-001",
  context: {
    identity: {
      userId: "user-001",
      issuer: "https://securetoken.google.com/angus",
      authenticatedAt: "2026-12-10T00:00:00.000Z",
    },
    permissions: ["read"],
  },
  message: "Recherche des informations",
  createdAt: "2026-12-10T00:00:00.000Z",
};

describe("ANGUS CORE", () => {
  it("accepte une demande avec un contexte authentifié valide", () => {
    const result = processRequest(validRequest);

    expect(result.status).toBe("success");
    expect(result.requestId).toBe("test-001");
    expect(result.metadata?.processed).toBe(true);
    expect(result.metadata?.userId).toBe("user-001");
  });

  it("refuse un contexte contenant une permission inconnue", () => {
    const result = processRequest({
      ...validRequest,
      context: {
        ...validRequest.context,
        permissions: ["admin"] as any,
      },
    });

    expect(result.status).toBe("error");
    expect(result.metadata?.code).toBe("INVALID_REQUEST");
  });

  it("refuse un message vide", () => {
    const result = processRequest({
      ...validRequest,
      message: "   ",
    });

    expect(result.status).toBe("error");
    expect(result.metadata?.code).toBe("INVALID_REQUEST");
  });

  it("refuse une identité absente", () => {
    const result = processRequest({
      ...validRequest,
      context: {
        ...validRequest.context,
        identity: {
          ...validRequest.context.identity,
          userId: "",
        },
      },
    });

    expect(result.status).toBe("error");
    expect(result.metadata?.code).toBe("INVALID_REQUEST");
  });

  it("refuse un émetteur absent", () => {
    const result = processRequest({
      ...validRequest,
      context: {
        ...validRequest.context,
        identity: {
          ...validRequest.context.identity,
          issuer: "",
        },
      },
    });

    expect(result.status).toBe("error");
    expect(result.metadata?.code).toBe("INVALID_REQUEST");
  });

  it("ne propose que les compétences autorisées en lecture", () => {
    const skills = getAvailableSkills(["read"]);

    expect(skills.map((skill) => skill.id)).toEqual(["recherche"]);
  });

  it("propose les compétences de préparation avec prepare", () => {
    const skills = getAvailableSkills(["prepare"]);

    expect(skills.map((skill) => skill.id)).toEqual([
      "organisation",
      "redaction",
    ]);
  });

  it("ne propose aucune compétence sans permission correspondante", () => {
    expect(getAvailableSkills([])).toEqual([]);
    expect(getAvailableSkills(["sensitive"])).toEqual([]);
  });

  it("transmet Recherche pour une demande de recherche", () => {
    const result = processRequest(validRequest);

    expect(result.metadata?.skills).toEqual([
      {
        id: "recherche",
        name: "Recherche",
        description:
          "Analyse une question et organise les informations utiles.",
        instructions:
          "Identifie les informations nécessaires, distingue les faits des hypothèses et présente les sources disponibles. Pour toute recherche demandant une source officielle, privilégie les pages du domaine officiel directement liées au sujet et écarte les pages simplement voisines. Pour chaque service ou prestation mentionné, exige une source officielle qui confirme explicitement ce service ; ne complète jamais une liste par déduction, connaissance générale ou vraisemblance. Si aucun élément officiel ne confirme un service, indique « non confirmé » ou omets-le. Cite chaque donnée factuelle immédiatement avec sa référence [Source 1], [Source 2], etc. fournie par le moteur, y compris chaque ligne de tableau ou élément de liste ; une URL seule ne remplace jamais la référence. Ne rédige aucune URL : le serveur conservera la référence et ajoutera le lien exact correspondant. Distingue date de publication et date de dernière mise à jour ; si cette dernière n'est pas explicitement indiquée, écris « non précisée ». Ne déduis jamais une date. Ne déclenche aucune action.",
      },
    ]);
  });

  it("sélectionne uniquement les compétences correspondant au message", () => {
    const result = processRequest({
      ...validRequest,
      context: {
        ...validRequest.context,
        permissions: ["prepare"],
      },
      message: "Prépare un planning et un document",
    });

    expect(
      (result.metadata?.skills as Array<{ id: string }>).map(
        (skill) => skill.id
      )
    ).toEqual(["organisation", "redaction"]);
  });

  it("ne transmet aucune compétence si le message ne correspond à aucune", () => {
    const result = processRequest({
      ...validRequest,
      message: "Bonjour ANGUS",
    });

    expect(result.metadata?.skills).toEqual([]);
  });

  it("ne transmet aucune compétence sans permission adaptée", () => {
    const result = processRequest({
      ...validRequest,
      context: {
        ...validRequest.context,
        permissions: ["sensitive"],
      },
    });

    expect(result.metadata?.skills).toEqual([]);
  });

  it("sélectionne Organisation pour une demande de planning", () => {
    const skills = getSkillsForMessage(
      "Aide-moi à faire du planning",
      ["prepare"]
    );

    expect(skills.map((skill) => skill.id)).toEqual([
      "organisation",
    ]);
  });

  it("sélectionne Rédaction pour une demande de rédaction", () => {
    const skills = getSkillsForMessage(
      "Prépare une rédaction",
      ["prepare"]
    );

    expect(skills.map((skill) => skill.id)).toEqual([
      "redaction",
    ]);
  });

  it("ne sélectionne pas une compétence non autorisée", () => {
    const skills = getSkillsForMessage(
      "Aide-moi à faire du planning",
      ["read"]
    );

    expect(skills).toEqual([]);
  });

  it("prépare une mission depuis le CORE", () => {
    const mission = prepareMission(
      {
        id: "mission-core-001",
        title: "Organiser un projet",
        objective: "Préparer les étapes du projet",
        createdAt: "2026-12-13T00:00:00.000Z",
        steps: [
          {
            id: "step-001",
            title: "Créer le planning",
            description: "Définir les étapes du projet",
            skillIds: ["organisation"],
            toolIds: [],
            dependsOn: [],
          },
        ],
      },
      {
        identity: {
          userId: "user-001",
          issuer: "https://securetoken.google.com/angus",
          authenticatedAt: "2026-12-13T00:00:00.000Z",
        },
        permissions: ["prepare"],
      }
    );

    expect(mission.userId).toBe("user-001");
    expect(mission.status).toBe("planned");
    expect(mission.steps[0].status).toBe("ready");
  });

  it("refuse de préparer une mission sans permission", () => {
    expect(() =>
      prepareMission(
        {
          id: "mission-core-002",
          title: "Projet interdit",
          objective: "Préparer un projet",
          createdAt: "2026-12-13T00:00:00.000Z",
          steps: [
            {
              id: "step-001",
              title: "Créer le planning",
              description: "Définir les étapes",
              skillIds: ["organisation"],
              toolIds: [],
              dependsOn: [],
            },
          ],
        },
        {
          identity: {
            userId: "user-001",
            issuer: "https://securetoken.google.com/angus",
            authenticatedAt: "2026-12-13T00:00:00.000Z",
          },
          permissions: ["read"],
        }
      )
    ).toThrow("Permission insuffisante : prepare.");
  });

  it("transmet les cinq outils de Gestion des missions avec modify", () => {
    const result = processRequest({
      ...validRequest,
      context: {
        ...validRequest.context,
        permissions: ["modify"],
      },
      message: "reprendre une mission",
    });

    expect(
      (result.metadata?.skills as Array<{ id: string }>).map(
        (skill) => skill.id
      )
    ).toEqual(["gestion-missions"]);

    expect(
      (result.metadata?.tools as Array<{ id: string }>).map(
        (tool) => tool.id
      )
    ).toEqual([
      "mission.pause",
      "mission.resume",
      "mission.cancel",
      "mission.step.execute-ai",
      "mission.step.retry-ai",
    ]);
  });

  it("ne transmet aucun outil de mission sans modify", () => {
    const result = processRequest({
      ...validRequest,
      context: {
        ...validRequest.context,
        permissions: ["read", "prepare"],
      },
      message: "reprendre une mission",
    });

    expect(result.metadata?.skills).toEqual([]);
    expect(result.metadata?.tools).toEqual([]);
  });

  it("prépare une mission avec ses agents sans lancer son exécution", () => {
    const result = prepareMissionWithAgents(
      {
        id: "mission-agents-001",
        title: "Recherche",
        objective: "Préparer une recherche",
        createdAt: "2026-12-21T00:00:00.000Z",
        steps: [
          {
            id: "step-001",
            title: "Effectuer la recherche",
            description: "Collecter les informations utiles",
            skillIds: ["recherche"],
            toolIds: [],
            dependsOn: [],
          },
        ],
      },
      {
        identity: {
          userId: "user-001",
          issuer: "https://securetoken.google.com/angus",
          authenticatedAt: "2026-12-21T00:00:00.000Z",
        },
        permissions: ["read"],
      }
    );

    expect(result.mission.status).toBe("planned");
    expect(result.agentPlan.valid).toBe(true);
    expect(result.agentPlan.assignments).toEqual([
      { stepId: "step-001", agentId: "researcher" },
    ]);
    expect(result.agentPlan.verifierAgentId).toBe("verifier");
    expect(result.mission.steps[0].status).toBe("ready");
  });
});
