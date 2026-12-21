
import type {
  CoreRequest,
  CoreResponse,
  AuthenticatedContext,
} from "../../contracts/src/index.js";

import { isAuthenticatedContext } from "../../security/src/index.js";
import {
  getSkillsForMessage,
  getToolsForSkills,
} from "./skills.js";
import {
  createMissionPlan,
  type MissionPlanInput,
} from "./missions.js";
import {
  getCoreSkillRegistry,
  getCoreToolRegistry,
} from "./skills.js";

export function processRequest(
  request: CoreRequest
): CoreResponse {
  const requestId = request?.requestId || "unknown";

  if (
    !request ||
    !request.requestId ||
    !isAuthenticatedContext(request.context) ||
    !request.message?.trim()
  ) {
    return {
      requestId,
      status: "error",
      message: "La demande est invalide.",
      metadata: {
        code: "INVALID_REQUEST",
      },
    };
  }

  const selectedSkills = getSkillsForMessage(
    request.message,
    request.context.permissions
  );

  const selectedTools = getToolsForSkills(
    selectedSkills,
    request.context.permissions
  );

  return {
    requestId,
    status: "success",
    message:
      "Le CORE ANGUS a bien reçu et validé la demande.",
    metadata: {
      stage: "core-foundation",
      processed: true,
      userId: request.context.identity.userId,
      skills: selectedSkills.map((skill) => ({
        id: skill.id,
        name: skill.name,
        description: skill.description,
        instructions: skill.instructions,
      })),
      tools: selectedTools.map((tool) => ({
        id: tool.id,
        name: tool.name,
        description: tool.description,
        requiredPermissions: tool.requiredPermissions,
      })),
    },
  };
}

export function prepareMission(
  input: MissionPlanInput,
  context: AuthenticatedContext
) {
  return createMissionPlan(
    input,
    context,
    getCoreSkillRegistry(),
    getCoreToolRegistry()
  );
}

export {
  getReadyMissionStepIds,
  selectNextMissionAction,
  type MissionOrchestrationDecision,
} from "./mission-orchestrator.js";

export {
  calculateMissionProgress,
  type MissionProgress,
} from "./mission-progress.js";

export {
  getCoreAgentRegistry,
  getAvailableAgents,
  getAgentsByRole,
} from "./agents.js";
export {
  planMissionAgents,
  type AgentPlan,
  type AgentAssignment,
  type AgentCollaborationMode,
} from "./agent-planner.js";