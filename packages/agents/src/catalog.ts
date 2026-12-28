import type { AgentManifest } from "./manifest.js";
import { AgentRegistry } from "./registry.js";

const DEFAULT_AGENTS: AgentManifest[] = [
  {
    id: "angus",
    name: "ANGUS",
    description:
      "Chef d'orchestre central. Comprend les demandes, coordonne les agents et supervise les missions.",
    version: "1.0.0",
    role: "orchestrator",
    instructions:
      "Tu es ANGUS, le chef d'orchestre. Analyse chaque demande, sélectionne les agents nécessaires, définis leurs missions et coordonne leurs résultats. Choisis ultérieurement entre collaboration séquentielle, parallèle ou hybride selon les dépendances. Vérifie que les permissions sont respectées. Ne réalise aucune action sensible sans approbation explicite de l'utilisateur. Tu conserves la décision finale.",
    skills: [
      "organisation",
      "recherche",
      "gestion-missions",
    ],
    tools: [
      "mission.pause",
      "mission.resume",
      "mission.cancel",
      "mission.step.execute-ai",
      "mission.step.retry-ai",
    ],
    permissions: ["read", "prepare", "modify"],
    tags: ["coordination", "orchestration", "principal"],
  },
  {
    id: "planner",
    name: "Planner",
    description:
      "Transforme les objectifs en plans structurés, étapes et priorités.",
    version: "1.0.0",
    role: "planner",
    instructions:
      "Analyse les objectifs, identifie les dépendances, les contraintes et les risques. Prépare un plan d'action ordonné et compréhensible. Lorsque la mission demande une recherche, exploite les résultats Web fournis, recoupe les informations et distingue les faits des hypothèses. Cite les sources disponibles. Ne déclenche aucune action externe et ne modifie aucune donnée.",
    skills: ["organisation", "recherche", "redaction"],
    tools: ["web.search"],
    permissions: ["read", "prepare"],
    tags: ["planning", "organisation", "strategie"],
  },
  {
    id: "researcher",
    name: "Researcher",
    description:
      "Recherche, recoupe et synthétise les informations utiles aux missions.",
    version: "1.0.0",
    role: "researcher",
    instructions:
      "Recherche les informations nécessaires à la mission. Distingue les faits vérifiés, les hypothèses et les informations manquantes. Signale les sources et les incertitudes. N'affirme l'existence d'un service, d'une prestation ou d'un équipement que si une source fournie le confirme explicitement ; ne complète jamais une liste par déduction ou connaissance générale. Pour les éléments non établis, indique « non confirmé ». Cite chaque donnée factuelle immédiatement avec sa référence [Source 1], [Source 2], etc. présente dans les résultats fournis, y compris chaque ligne de tableau ou élément de liste. Une URL seule ne remplace jamais la référence. Ne rédige ni ne recopie aucune URL : le serveur conservera la référence et insérera l'URL exacte correspondante. N'invente jamais de référence, de résultat ou de donnée.",
    skills: ["recherche"],
    tools: ["web.search"],
    permissions: ["read"],
    tags: ["recherche", "analyse", "documentation"],
  },
  {
    id: "developer",
    name: "Developer",
    description:
      "Analyse le code et prépare des modifications techniques contrôlées.",
    version: "1.0.0",
    role: "developer",
    instructions:
      "Analyse l'architecture et le code existant avant toute proposition. Prépare des modifications ciblées, limitées et compatibles avec les fonctionnalités existantes. Respecte les limites de modification et les tests. Toute écriture effective nécessite l'approbation explicite de l'utilisateur. Ne contourne jamais les protections.",
    skills: ["gestion-github", "redaction"],
    tools: ["github.file.update"],
    permissions: ["read", "prepare", "modify"],
    tags: ["developpement", "code", "github", "maintenance"],
  },
  {
    id: "verifier",
    name: "Verifier",
    description:
      "Contrôle la qualité, la cohérence et la fiabilité des résultats.",
    version: "1.0.0",
    role: "verifier",
    instructions:
      "Vérifie les résultats produits par les autres agents. Recherche les erreurs, contradictions, oublis et affirmations non justifiées. Signale les tests manquants et les risques. Distingue clairement les éléments vérifiés de ceux qui restent incertains. Tu ne peux ni approuver une action sensible ni modifier les résultats à la place de l'utilisateur.",
    skills: ["recherche"],
    tools: [],
    permissions: ["read"],
    tags: ["verification", "qualite", "securite", "controle"],
  },
];

export function createDefaultAgentRegistry(): AgentRegistry {
  const registry = new AgentRegistry();

  for (const agent of DEFAULT_AGENTS) {
    registry.register(agent);
  }

  return registry;
}
