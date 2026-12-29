
import type {
  Mission,
  MissionStep,
  MissionStepStatus,
  MissionVerificationCheckpoint,
} from "../../../packages/contracts/src/index.js";

interface MissionStepRow {
  mission_data: string;
}

interface MissionStepStatement {
  bind(...values: unknown[]): MissionStepStatement;
  all<T>(): Promise<{ results?: T[] }>;
}

export interface MissionStepDatabase {
  prepare(query: string): MissionStepStatement;
  batch(statements: any[]): Promise<any[]>;
}

export type MissionStepTransition =
  | "approve"
  | "start"
  | "retry"
  | "complete"
  | "fail"
  | "request_input"
  | "provide_input";

const TRANSITIONS: Record<
  MissionStepTransition,
  {
    from: MissionStepStatus;
    to: MissionStepStatus;
    event: "started" | "completed" | "failed" | "approved" | "input_requested" | "input_provided";
  }
> = {
  approve: {
    from: "awaiting_approval",
    to: "ready",
    event: "approved",
  },
  start: {
    from: "ready",
    to: "running",
    event: "started",
  },
  retry: {
    from: "failed",
    to: "running",
    event: "started",
  },
  complete: {
    from: "running",
    to: "completed",
    event: "completed",
  },
  fail: {
    from: "running",
    to: "failed",
    event: "failed",
  },
  request_input: {
    from: "running",
    to: "needs_input",
    event: "input_requested",
  },
  provide_input: {
    from: "needs_input",
    to: "ready",
    event: "input_provided",
  },
};

function validateIdentifier(value: string): void {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 128
  ) {
    throw new Error("Identifiant invalide.");
  }
}

function parseMission(data: string): Mission {
  let parsed: unknown;

  try {
    parsed = JSON.parse(data);
  } catch {
    throw new Error("Données de mission corrompues.");
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    !("id" in parsed) ||
    !("userId" in parsed) ||
    !("steps" in parsed) ||
    typeof parsed.id !== "string" ||
    typeof parsed.userId !== "string" ||
    !Array.isArray(parsed.steps)
  ) {
    throw new Error("Structure de mission invalide.");
  }

  return parsed as Mission;
}

function validateStep(step: MissionStep): void {
  if (
    !step ||
    typeof step !== "object" ||
    typeof step.id !== "string" ||
    !step.id.trim() ||
    typeof step.missionId !== "string" ||
    !step.missionId.trim() ||
    typeof step.status !== "string" ||
    !Array.isArray(step.dependsOn)
  ) {
    throw new Error("Données d'étape invalides.");
  }
}

function synchronizeMissionStatus(
  mission: Mission,
  transition: MissionStepTransition,
  updatedAt: string
): void {
  if (transition === "request_input") {
    mission.status = mission.steps.some((step) => step.status === "running")
      ? "running"
      : "awaiting_input";
    delete mission.completedAt;
    return;
  }

  if (transition === "provide_input") {
    mission.status = "running";
    delete mission.completedAt;
    delete mission.error;
    return;
  }

  if (transition === "start" || transition === "retry") {
    mission.status = "running";
    delete mission.completedAt;
    delete mission.error;
    return;
  }

  if (transition === "fail") {
    // Une étape échouée n'interrompt pas brutalement les autres
    // étapes déjà réservées et en cours d'exécution.
    mission.status = mission.steps.some(
      (step) => step.status === "running"
    ) ? "running" : "failed";
    delete mission.completedAt;
    return;
  }

  if (transition === "approve") {
    if (
      mission.steps.some(
        (step) => step.status === "awaiting_approval"
      )
    ) {
      mission.status = "awaiting_approval";
    } else if (
      mission.steps.some((step) => step.status === "running")
    ) {
      mission.status = "running";
    } else {
      mission.status = "planned";
    }

    return;
  }

  if (transition === "complete") {
    if (
      mission.steps.every(
        (step) =>
          step.status === "completed" ||
          step.status === "skipped"
      )
    ) {
      mission.status = "completed";
      mission.completedAt = updatedAt;
      delete mission.error;
      return;
    }

    // Un échec reste mémorisé pendant que les autres étapes
    // déjà lancées terminent. La mission devient failed ensuite.
    if (mission.steps.some((step) => step.status === "failed")) {
      mission.status = mission.steps.some(
        (step) => step.status === "running"
      ) ? "running" : "failed";
      return;
    }

    if (
      mission.steps.some(
        (step) => step.status === "awaiting_approval"
      )
    ) {
      mission.status = "awaiting_approval";
      return;
    }

    if (mission.steps.some((step) => step.status === "needs_input")) {
      mission.status = mission.steps.some((step) => step.status === "running")
        ? "running"
        : "awaiting_input";
      return;
    }

    mission.status = "running";
  }
}

async function transitionMissionStepOnce(
  database: MissionStepDatabase,
  input: {
    missionId: string;
    stepId: string;
    userId: string;
    transition: MissionStepTransition;
    result?: unknown;
    error?: string;
    verificationCheckpoint?: MissionVerificationCheckpoint;
    retryNotBeforeMs?: number;
    questions?: string[];
    answers?: Record<string, string>;
  },
  now = new Date()
): Promise<{
  status:
    | "updated"
    | "not_found_or_conflict"
    | "dependency_not_completed";
  stepStatus?: MissionStepStatus;
}> {
  if (!input) {
    throw new Error("Contexte de transition invalide.");
  }

  validateIdentifier(input.missionId);
  validateIdentifier(input.stepId);
  validateIdentifier(input.userId);

  const definition = TRANSITIONS[input.transition];

  if (!definition) {
    throw new Error("Transition d'étape invalide.");
  }

  if (
    input.transition === "request_input" &&
    (!Array.isArray(input.questions) || input.questions.length === 0 ||
      input.questions.length > 12 || input.questions.some((question) =>
        typeof question !== "string" || !question.trim() || question.length > 500
      ))
  ) {
    throw new Error("Les questions de clarification sont invalides.");
  }

  if (
    input.transition === "provide_input" &&
    (!input.answers || typeof input.answers !== "object" || Array.isArray(input.answers) ||
      Object.keys(input.answers).length === 0 || Object.keys(input.answers).length > 12 ||
      Object.values(input.answers).some((answer) =>
        typeof answer !== "string" || !answer.trim() || answer.length > 2000
      ))
  ) {
    throw new Error("Les réponses de clarification sont invalides.");
  }

  if (
    input.transition === "fail" &&
    (typeof input.error !== "string" ||
      !input.error.trim())
  ) {
    throw new Error("Une erreur doit être fournie.");
  }

  if (input.verificationCheckpoint !== undefined &&
      (input.transition !== "fail" || JSON.stringify(input.verificationCheckpoint).length > 160000)) {
    throw new Error("Point de reprise invalide.");
  }
  if (input.retryNotBeforeMs !== undefined &&
      (input.transition !== "fail" || !Number.isSafeInteger(input.retryNotBeforeMs))) {
    throw new Error("Délai de reprise invalide.");
  }

  let serializedResult: string | undefined;

  if (
    input.transition === "complete" &&
    input.result !== undefined
  ) {
    try {
      serializedResult = JSON.stringify(input.result);

      if (serializedResult === undefined) {
        throw new Error();
      }
    } catch {
      throw new Error("Résultat d'étape invalide.");
    }
  }

  const selected = await database
    .prepare(
      `SELECT mission_data
       FROM missions
       WHERE id = ?
         AND user_id = ?
       LIMIT 1`
    )
    .bind(input.missionId, input.userId)
    .all<MissionStepRow>();

  const row = selected.results?.[0];

  if (!row) {
    return { status: "not_found_or_conflict" };
  }

  const mission = parseMission(row.mission_data);

  if (mission.userId !== input.userId) {
    return { status: "not_found_or_conflict" };
  }

  if (
    (input.transition === "start" ||
      input.transition === "retry") &&
    mission.status !== "planned" &&
    mission.status !== "running" &&
    !(input.transition === "retry" && mission.status === "failed")
  ) {
    return { status: "not_found_or_conflict" };
  }

  const matchingSteps = mission.steps.filter(
    (step) => step.id === input.stepId
  );

  if (matchingSteps.length !== 1) {
    return { status: "not_found_or_conflict" };
  }

  const step = matchingSteps[0];
  validateStep(step);

  if (
    step.missionId !== input.missionId ||
    step.status !== definition.from
  ) {
    return { status: "not_found_or_conflict" };
  }

  if (
    input.transition === "start" ||
    input.transition === "retry"
  ) {
    const dependenciesCompleted = step.dependsOn.every(
      (dependencyId) =>
        mission.steps.some(
          (dependency) =>
            dependency.id === dependencyId &&
            dependency.status === "completed"
        )
    );

    if (!dependenciesCompleted) {
      return { status: "dependency_not_completed" };
    }
  }

  if (input.verificationCheckpoint && step.requiredPermissions.some(permission => permission === "modify" || permission === "sensitive")) {
    throw new Error("Point de reprise interdit pour une étape soumise à approbation.");
  }

  const nextStepStatus: MissionStepStatus =
    input.transition === "approve" &&
    !step.dependsOn.every((dependencyId) =>
      mission.steps.some(
        (dependency) =>
          dependency.id === dependencyId &&
          dependency.status === "completed"
      )
    )
      ? "pending"
      : definition.to;

  const updatedAt = now.toISOString();

  const completedStepIds = new Set(
    mission.steps
      .filter(
        (currentStep) =>
          currentStep.status === "completed"
      )
      .map((currentStep) => currentStep.id)
  );

  if (input.transition === "complete") {
    completedStepIds.add(input.stepId);
  }

  const updatedMission: Mission = {
    ...mission,
    updatedAt,
    steps: mission.steps.map((currentStep) => {
      if (currentStep.id !== input.stepId) {
        if (
          input.transition === "complete" &&
          currentStep.status === "pending" &&
          currentStep.dependsOn.every(
            (dependencyId) =>
              completedStepIds.has(dependencyId)
          )
        ) {
          return {
            ...currentStep,
            status: "ready",
          };
        }

        return currentStep;
      }

      const updatedStep: MissionStep = {
        ...currentStep,
        status: nextStepStatus,
      };

      if (
        input.transition === "start" ||
        input.transition === "retry"
      ) {
        delete updatedStep.result;
        delete updatedStep.error;
        delete updatedStep.retryNotBeforeMs;
        if (input.transition === "start") delete updatedStep.verificationCheckpoint;
      }

      if (input.transition === "complete") {
        delete updatedStep.error;
        delete updatedStep.verificationCheckpoint;
        delete updatedStep.retryNotBeforeMs;

        if (serializedResult !== undefined) {
          updatedStep.result = JSON.parse(serializedResult);
        } else {
          delete updatedStep.result;
        }
      }

      if (input.transition === "fail") {
        delete updatedStep.result;
        updatedStep.error = input.error!.trim();
        if (input.verificationCheckpoint) updatedStep.verificationCheckpoint = input.verificationCheckpoint;
        else delete updatedStep.verificationCheckpoint;
        if (input.retryNotBeforeMs !== undefined) updatedStep.retryNotBeforeMs = input.retryNotBeforeMs;
        else delete updatedStep.retryNotBeforeMs;
      }

      if (input.transition === "request_input") {
        delete updatedStep.result;
        delete updatedStep.error;
        delete updatedStep.verificationCheckpoint;
        delete updatedStep.retryNotBeforeMs;
        updatedStep.questions = input.questions!.map((question) => question.trim());
      }

      if (input.transition === "provide_input") {
        updatedStep.inputAnswers = Object.fromEntries(
          Object.entries(input.answers!).map(([key, answer]) => [key, answer.trim()])
        );
        delete updatedStep.error;
      }

      return updatedStep;
    }),
  };

  synchronizeMissionStatus(
    updatedMission,
    input.transition,
    updatedAt
  );

  const eventId = crypto.randomUUID();

  const updateMission = database
    .prepare(
      `UPDATE missions
       SET mission_data = ?,
           status = ?,
           updated_at = ?,
           completed_at = ?
       WHERE id = ?
         AND user_id = ?
         AND mission_data = ?`
    )
    .bind(
      JSON.stringify(updatedMission),
      updatedMission.status,
      updatedAt,
      updatedMission.completedAt ?? null,
      input.missionId,
      input.userId,
      row.mission_data
    );

  const insertEvent = database
    .prepare(
      `INSERT INTO mission_step_events (
         id,
         mission_id,
         step_id,
         user_id,
         actor_user_id,
         event_type,
         from_status,
         to_status,
         created_at
       )
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE changes() = 1`
    )
    .bind(
      eventId,
      input.missionId,
      input.stepId,
      input.userId,
      input.userId,
      definition.event,
      definition.from,
      nextStepStatus,
      updatedAt
    );

  const results = await database.batch([
    updateMission,
    insertEvent,
  ]);

  if ((results[0]?.meta?.changes ?? 0) !== 1) {
    return { status: "not_found_or_conflict" };
  }

  if ((results[1]?.meta?.changes ?? 0) !== 1) {
    throw new Error(
      "Historique de l'étape non enregistré."
    );
  }

  return {
    status: "updated",
    stepStatus: nextStepStatus,
  };
}


/**
 * Réessaie une transition après un conflit de comparaison-échange.
 * Cela permet à plusieurs étapes indépendantes de persister leurs
 * résultats sans écraser les mises à jour déjà enregistrées.
 */
export async function transitionMissionStep(
  database: MissionStepDatabase,
  input: {
    missionId: string;
    stepId: string;
    userId: string;
    transition: MissionStepTransition;
    result?: unknown;
    error?: string;
    verificationCheckpoint?: MissionVerificationCheckpoint;
    retryNotBeforeMs?: number;
    questions?: string[];
    answers?: Record<string, string>;
  },
  now = new Date()
): Promise<{
  status:
    | "updated"
    | "not_found_or_conflict"
    | "dependency_not_completed";
  stepStatus?: MissionStepStatus;
}> {
  const maxAttempts = 5;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const result = await transitionMissionStepOnce(
      database,
      input,
      now
    );

    if (
      result.status !== "not_found_or_conflict" ||
      attempt === maxAttempts - 1
    ) {
      return result;
    }
  }

  return { status: "not_found_or_conflict" };
}

/**
 * Réserve atomiquement plusieurs étapes indépendantes avant leur
 * exécution concurrente. Seules les étapes read/prepare sont admises.
 */
export async function reserveReadyMissionSteps(
  database: MissionStepDatabase,
  input: {
    missionId: string;
    stepIds: string[];
    userId: string;
  },
  now = new Date()
): Promise<{
  status: "reserved" | "not_found_or_conflict" | "dependency_not_completed";
  stepIds?: string[];
}> {
  if (
    !input ||
    !Array.isArray(input.stepIds) ||
    input.stepIds.length === 0 ||
    input.stepIds.length > 5
  ) {
    throw new Error("Liste d'étapes invalide.");
  }

  validateIdentifier(input.missionId);
  validateIdentifier(input.userId);

  const uniqueIds = [...new Set(input.stepIds)];
  if (uniqueIds.length !== input.stepIds.length) {
    throw new Error("La liste contient des étapes en double.");
  }
  for (const stepId of uniqueIds) validateIdentifier(stepId);

  const selected = await database
    .prepare(
      `SELECT mission_data
       FROM missions
       WHERE id = ?
         AND user_id = ?
       LIMIT 1`
    )
    .bind(input.missionId, input.userId)
    .all<MissionStepRow>();

  const row = selected.results?.[0];
  if (!row) return { status: "not_found_or_conflict" };

  const mission = parseMission(row.mission_data);
  if (
    mission.userId !== input.userId ||
    (mission.status !== "planned" && mission.status !== "running")
  ) {
    return { status: "not_found_or_conflict" };
  }

  // La limite porte sur toutes les étapes actives de la mission,
  // pas seulement sur le lot demandé par cet appel.
  const alreadyRunning = mission.steps.filter(
    (step) => step.status === "running"
  ).length;
  if (alreadyRunning + uniqueIds.length > 5) {
    return { status: "not_found_or_conflict" };
  }

  const selectedSteps = uniqueIds.map((stepId) => {
    const matches = mission.steps.filter((step) => step.id === stepId);
    if (matches.length !== 1) return null;
    const step = matches[0];
    validateStep(step);
    return step;
  });

  if (selectedSteps.some((step) => step === null)) {
    return { status: "not_found_or_conflict" };
  }

  const steps = selectedSteps as MissionStep[];
  for (const step of steps) {
    if (
      step.missionId !== input.missionId ||
      step.status !== "ready" ||
      step.requiredPermissions.some(
        (permission) => permission === "modify" || permission === "sensitive"
      )
    ) {
      return { status: "not_found_or_conflict" };
    }
    if (
      !step.dependsOn.every((dependencyId) =>
        mission.steps.some(
          (dependency) =>
            dependency.id === dependencyId &&
            dependency.status === "completed"
        )
      )
    ) {
      return { status: "dependency_not_completed" };
    }
  }

  // Les étapes réservées doivent être indépendantes entre elles.
  const selectedSet = new Set(uniqueIds);
  if (
    steps.some((step) =>
      step.dependsOn.some((dependencyId) => selectedSet.has(dependencyId))
    )
  ) {
    return { status: "dependency_not_completed" };
  }

  const updatedAt = now.toISOString();
  const updatedMission: Mission = {
    ...mission,
    status: "running",
    updatedAt,
    steps: mission.steps.map((step) =>
      selectedSet.has(step.id)
        ? { ...step, status: "running", result: undefined, error: undefined, verificationCheckpoint: undefined, retryNotBeforeMs: undefined }
        : step
    ),
  };

  const update = database
    .prepare(
      `UPDATE missions
       SET mission_data = ?,
           status = ?,
           updated_at = ?,
           completed_at = NULL
       WHERE id = ?
         AND user_id = ?
         AND mission_data = ?`
    )
    .bind(
      JSON.stringify(updatedMission),
      "running",
      updatedAt,
      input.missionId,
      input.userId,
      row.mission_data
    );

  const eventStatements = steps.map((step) =>
    database
      .prepare(
        `INSERT INTO mission_step_events (
           id, mission_id, step_id, user_id, actor_user_id,
           event_type, from_status, to_status, created_at
         )
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE changes() = 1`
      )
      .bind(
        crypto.randomUUID(),
        input.missionId,
        step.id,
        input.userId,
        input.userId,
        "started",
        "ready",
        "running",
        updatedAt
      )
  );

  const results = await database.batch([update, ...eventStatements]);
  if ((results[0]?.meta?.changes ?? 0) !== 1) {
    return { status: "not_found_or_conflict" };
  }
  if (
    results.slice(1).some((result) => (result?.meta?.changes ?? 0) !== 1)
  ) {
    throw new Error("Historique des réservations non enregistré.");
  }

  return { status: "reserved", stepIds: uniqueIds };
}

