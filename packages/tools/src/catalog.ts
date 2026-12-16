
import { ToolRegistry } from "./registry.js";

export function createDefaultToolRegistry(): ToolRegistry {
  const registry = new ToolRegistry();

  const tools = [
    {
      id: "mission.pause",
      name: "Mettre une mission en pause",
      description: "Suspend une mission en cours.",
      requiredPermissions: ["modify"],
    },
    {
      id: "mission.resume",
      name: "Reprendre une mission",
      description: "Reprend une mission suspendue.",
      requiredPermissions: ["modify"],
    },
    {
      id: "mission.cancel",
      name: "Annuler une mission",
      description: "Annule une mission.",
      requiredPermissions: ["modify"],
    },
    {
      id: "mission.step.execute-ai",
      name: "Exécuter une étape IA",
      description: "Exécute une étape après approbation.",
      requiredPermissions: ["modify"],
    },
    {
      id: "mission.step.retry-ai",
      name: "Reprendre une étape IA",
      description: "Relance une étape en échec après approbation.",
      requiredPermissions: ["modify"],
    },
  ] as const;

  for (const tool of tools) {
    registry.register(tool);
  }

  return registry;
}
