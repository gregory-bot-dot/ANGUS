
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
      "Identifie les informations nécessaires, distingue les faits des hypothèses et présente les sources disponibles. Pour toute recherche demandant une source officielle, privilégie les pages du domaine officiel directement liées au sujet et écarte les pages simplement voisines. Pour chaque service ou prestation mentionné, exige une source officielle qui confirme explicitement ce service ; ne complète jamais une liste par déduction, connaissance générale ou vraisemblance. Si aucun élément officiel ne confirme un service, indique « non confirmé » ou omets-le. Cite chaque donnée factuelle immédiatement avec sa référence [Source 1], [Source 2], etc. fournie par le moteur, y compris chaque ligne de tableau ou élément de liste ; une URL seule ne remplace jamais la référence. Ne rédige aucune URL : le serveur conservera la référence et ajoutera le lien exact correspondant. Distingue date de publication et date de dernière mise à jour ; si cette dernière n'est pas explicitement indiquée, écris « non précisée ». Ne déduis jamais une date. Ne déclenche aucune action.",
    tools: ["web.search"],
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
  {
    id: "gestion-github",
    name: "Gestion du dépôt GitHub",
    description:
      "Prépare et propose des modifications contrôlées dans le dépôt ANGUS.",
    version: "1.0.0",
    instructions:
      "Analyse la demande concernant le dépôt ANGUS. Prépare une modification précise et limitée. Utilise uniquement l'outil GitHub autorisé par le serveur. Toute écriture doit être proposée pour approbation explicite. Ne prétends jamais qu'un fichier a été modifié avant confirmation de l'exécution.",
    tools: ["github.file.update"],
    permissions: ["modify"],
    tags: ["github", "depot", "repository", "code"],
    aliases: [
      "github",
      "git hub",
      "depot angus",
      "repository",
      "modifier un fichier",
      "modifier le code",
      "mettre a jour un fichier",
      "commit",
      "ecriture github",
    ],
  },
];

export function createDefaultSkillRegistry(): SkillRegistry {
  const registry = new SkillRegistry();

  for (const skill of DEFAULT_SKILLS) {
    registry.register(skill);
  }

  return registry;
}
