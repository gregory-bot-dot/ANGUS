
import { ToolRegistry } from "./registry.js";

export function createDefaultToolRegistry(): ToolRegistry {
  const registry = new ToolRegistry();

  const tools = [
    {
      id: "web.search",
      name: "Recherche Web",
      description: "Effectue une recherche Internet en lecture seule et retourne des sources vérifiables.",
      requiredPermissions: ["read"],
      inputSchema: {
        query: {
          type: "string",
          required: true,
          description: "Question ou sujet à rechercher sur le Web.",
          maxLength: 1000,
        },
      },
    },
    {
      id: "mission.pause",
      name: "Mettre une mission en pause",
      description: "Suspend une mission en cours.",
      requiredPermissions: ["modify"],
      inputSchema: {
        missionId: {
          type: "string",
          required: true,
          description: "Identifiant de la mission.",
          maxLength: 128,
        },
        expectedStatus: {
          type: "string",
          required: true,
          description: "État actuel attendu de la mission.",
          maxLength: 32,
        },
      },
    },
    {
      id: "mission.resume",
      name: "Reprendre une mission",
      description: "Reprend une mission suspendue.",
      requiredPermissions: ["modify"],
      inputSchema: {
        missionId: {
          type: "string",
          required: true,
          description: "Identifiant de la mission.",
          maxLength: 128,
        },
        expectedStatus: {
          type: "string",
          required: true,
          description: "État actuel attendu de la mission.",
          maxLength: 32,
        },
      },
    },
    {
      id: "mission.cancel",
      name: "Annuler une mission",
      description: "Annule une mission.",
      requiredPermissions: ["modify"],
      inputSchema: {
        missionId: {
          type: "string",
          required: true,
          description: "Identifiant de la mission.",
          maxLength: 128,
        },
        expectedStatus: {
          type: "string",
          required: true,
          description: "État actuel attendu de la mission.",
          maxLength: 32,
        },
      },
    },
    {
      id: "mission.step.execute-ai",
      name: "Exécuter une étape IA",
      description: "Exécute une étape après approbation.",
      requiredPermissions: ["modify"],
      inputSchema: {
        missionId: {
          type: "string",
          required: true,
          description: "Identifiant de la mission.",
          maxLength: 128,
        },
        stepId: {
          type: "string",
          required: true,
          description: "Identifiant de l'étape.",
          maxLength: 128,
        },
      },
    },
    {
      id: "mission.step.retry-ai",
      name: "Reprendre une étape IA",
      description: "Relance une étape en échec après approbation.",
      requiredPermissions: ["modify"],
      inputSchema: {
        missionId: {
          type: "string",
          required: true,
          description: "Identifiant de la mission.",
          maxLength: 128,
        },
        stepId: {
          type: "string",
          required: true,
          description: "Identifiant de l'étape.",
          maxLength: 128,
        },
      },
    },
    {
      id: "github.file.update",
      name: "Modifier un fichier GitHub",
      description:
        "Propose la création ou la modification d'un fichier dans le dépôt ANGUS. Exécution uniquement après approbation explicite.",
      requiredPermissions: ["modify"],
      inputSchema: {
        path: {
          type: "string",
          required: true,
          description: "Chemin du fichier dans le dépôt ANGUS.",
          maxLength: 240,
        },
        content: {
          type: "string",
          required: true,
          description: "Contenu complet proposé pour le fichier.",
          maxLength: 10000,
        },
        commitMessage: {
          type: "string",
          required: true,
          description: "Message du commit GitHub.",
          maxLength: 200,
        },
      },
    },
  ] as const;

  for (const tool of tools) {
    registry.register(tool);
  }

  return registry;
}
