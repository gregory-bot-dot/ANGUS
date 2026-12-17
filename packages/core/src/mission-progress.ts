
import type { Mission } from "../../contracts/src/index.js";

export interface MissionProgress {
  totalSteps: number;
  completedSteps: number;
  readySteps: number;
  runningSteps: number;
  awaitingApprovalSteps: number;
  pendingSteps: number;
  failedSteps: number;
  skippedSteps: number;
  cancelledSteps: number;
  percentage: number;
}

export function calculateMissionProgress(
  mission: Mission
): MissionProgress {
  const steps = Array.isArray(mission?.steps)
    ? mission.steps
    : [];

  const count = (status: string) =>
    steps.filter((step) => step.status === status).length;

  const totalSteps = steps.length;
  const completedSteps = count("completed");
  const skippedSteps = count("skipped");

  const percentage =
    totalSteps === 0
      ? 0
      : Math.round(
          ((completedSteps + skippedSteps) / totalSteps) * 100
        );

  return {
    totalSteps,
    completedSteps,
    readySteps: count("ready"),
    runningSteps: count("running"),
    awaitingApprovalSteps: count("awaiting_approval"),
    pendingSteps: count("pending"),
    failedSteps: count("failed"),
    skippedSteps,
    cancelledSteps: count("cancelled"),
    percentage,
  };
}
