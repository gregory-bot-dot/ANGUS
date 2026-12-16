
import type { SkillManifest } from "./manifest.js";
import { SkillRegistry } from "./registry.js";

const DEFAULT_SKILLS: SkillManifest[] = [
  {
    id: "organisation",
    name: "Organisation",
    description: "Structure les objectifs et prépare des plans d'action.",
    version: "1.0.0",
    instructions:
      "Analyse l'objectif, découpe-le en étapes et propose un plan clair. Ne déclenche aucune action.",
    tools: [],
    permissions: ["prepare"],
    tags: ["organisation", "planning", "taches"],
    aliases: [
      "organiser",
      "planifier",
      "programme",
      "priorites",
      "etapes",
      "todo",
      "liste de taches",
    ],
  },
  {
    id: "recherche",
    name: "Recherche",
    description: "Analyse une question et organise les informations utiles.",
    version: "1.0.0",
    instructions:
      "Identifie les informations nécessaires, distingue les faits des hypothèses et présente les sources disponibles. Ne déclenche aucune action.",
    tools: [],
    permissions: ["read"],
    tags: ["recherche", "analyse", "information"],
    aliases: [
      "chercher",
      "trouver",
      "explique",
      "documentation",
      "comparaison",
      "renseignements",
      "informations",
    ],
  },
  {
    id: "redaction",
    name: "Rédaction",
    description: "Prépare des textes et documents adaptés à une demande.",
    version: "1.0.0",
    instructions:
      "Rédige un contenu adapté à la demande. Prépare uniquement un brouillon, sans publication ni envoi.",
    tools: [],
    permissions: ["prepare"],
    tags: ["redaction", "texte", "document"],
    aliases: [
      "ecrire",
      "redige",
      "courriel",
      "email",
      "mail",
      "message",
      "lettre",
      "reformuler",
    ],
  },
];

  {
    id: "gestion-missions",
    name: "Gestion des missions",
    description: "Prépare et pilote les opérations liées aux missions ANGUS.",
    version: "1.0.0",
    instructions:
      "Identifie l'opération demandée. Les actions de modification nécessitent toujours une approbation explicite. Ne contourne jamais les permissions.",
    tools: [
      "mission.pause",
      "mission.resume",
      "mission.cancel",
      "mission.step.execute-ai",
      "mission.step.retry-ai",
    ],
    permissions: ["modify"],
    tags: ["mission", "execution", "pilotage"],
    aliases: [
      "gerer une mission",
      "mettre en pause",
      "reprendre une mission",
      "annuler une mission",
      "relancer une etape",
    ],
  },

export function createDefaultSkillRegistry(): SkillRegistry {
  const registry = new SkillRegistry();

  for (const skill of DEFAULT_SKILLS) {
    registry.register(skill);
  }

  return registry;
}
