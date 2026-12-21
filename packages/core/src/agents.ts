
import type { PermissionLevel } from "../../contracts/src/index.js";
import {
  createDefaultAgentRegistry,
} from "../../agents/src/catalog.js";
import type {
  AgentManifest,
  AgentRole,
} from "../../agents/src/manifest.js";

const agentRegistry = createDefaultAgentRegistry();

export function getCoreAgentRegistry() {
  return agentRegistry;
}

export function getAvailableAgents(
  permissions: readonly PermissionLevel[]
): AgentManifest[] {
  return agentRegistry.availableForPermissions(permissions);
}

export function getAgentsByRole(
  role: AgentRole,
  permissions: readonly PermissionLevel[]
): AgentManifest[] {
  return getAvailableAgents(permissions).filter(
    (agent) => agent.role === role
  );
}
