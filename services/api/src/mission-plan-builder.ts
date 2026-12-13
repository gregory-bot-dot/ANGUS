
import type { MissionPlanInput } from "../../../packages/core/src/missions.js";
import type { AIPlannedMission } from "./mission-plan-parser.js";

export interface MissionPlanMetadata {
  id: string;
  createdAt: string;
}

export function buildMissionPlanInput(
  plan: AIPlannedMission,
  metadata: MissionPlanMetadata
): MissionPlanInput {
  if (
    !metadata.id.trim() ||
    !Number.isFinite(Date.parse(metadata.createdAt))
  ) {
    throw new Error("Métadonnées de mission invalides.");
  }

  if (!Array.isArray(plan.steps) || plan.steps.length === 0) {
    throw new Error("La mission doit contenir au moins une étape.");
  }

  const steps = plan.steps.map((step, index) => {
    if (
      !Array.isArray(step.dependsOn) ||
      step.dependsOn.some(
        (dependency) =>
          !Number.isInteger(dependency) ||
          dependency < 0 ||
          dependency >= index
      )
    ) {
      throw new Error(
        `Dépendances invalides pour l'étape ${index + 1}.`
      );
    }

    return {
      id: `step-${index + 1}`,
      title: step.title,
      description: step.description,
      skillIds: [...step.skillIds],
      toolIds: [],
      dependsOn: step.dependsOn.map(
        (dependency) => `step-${dependency + 1}`
      ),
    };
  });

  return {
    id: metadata.id,
    title: plan.title,
    objective: plan.objective,
    createdAt: metadata.createdAt,
    steps,
  };
}
