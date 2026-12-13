
export interface AIPlannedStep {
  title: string;
  description: string;
  skillIds: string[];
  dependsOn: number[];
}

export interface AIPlannedMission {
  title: string;
  objective: string;
  clarificationQuestions: string[];
  steps: AIPlannedStep[];
}

export type AIPlannedMissionResult =
  | {
      status: "ready";
      plan: AIPlannedMission;
    }
  | {
      status: "clarification";
      questions: string[];
    };

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function hasExactKeys(
  value: Record<string, unknown>,
  expected: string[]
): boolean {
  const actual = Object.keys(value);

  return (
    actual.length === expected.length &&
    expected.every((key) => actual.includes(key))
  );
}

function readText(
  value: unknown,
  maxLength: number
): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maxLength
  ) {
    throw new Error("Texte de mission invalide.");
  }

  return value.trim();
}

export function parseAIPlannedMission(
  raw: string,
  allowedSkillIds: readonly string[]
): AIPlannedMissionResult {
  if (
    typeof raw !== "string" ||
    raw.length === 0 ||
    raw.length > 32000
  ) {
    throw new Error("Réponse IA vide ou trop volumineuse.");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("La réponse IA ne contient pas un JSON valide.");
  }

  if (
    !isRecord(parsed) ||
    !hasExactKeys(parsed, [
      "title",
      "objective",
      "clarificationQuestions",
      "steps",
    ])
  ) {
    throw new Error("Format de mission invalide.");
  }

  const title = readText(parsed.title, 120);
  const objective = readText(parsed.objective, 1000);

  if (
    !Array.isArray(parsed.clarificationQuestions) ||
    parsed.clarificationQuestions.length > 5 ||
    !parsed.clarificationQuestions.every(
      (question) =>
        typeof question === "string" &&
        question.trim().length > 0 &&
        question.trim().length <= 300
    )
  ) {
    throw new Error("Questions de clarification invalides.");
  }

  const questions = parsed.clarificationQuestions.map(
    (question) => (question as string).trim()
  );

  if (
    !Array.isArray(parsed.steps) ||
    parsed.steps.length > 20
  ) {
    throw new Error("Liste des étapes invalide.");
  }

  if (questions.length > 0) {
    if (parsed.steps.length !== 0) {
      throw new Error(
        "Une demande de clarification ne peut pas contenir d'étapes."
      );
    }

    return {
      status: "clarification",
      questions,
    };
  }

  if (parsed.steps.length === 0) {
    throw new Error("La mission ne contient aucune étape.");
  }

  const allowedSkills = new Set(allowedSkillIds);

  const steps: AIPlannedStep[] = parsed.steps.map(
    (value, index) => {
      if (
        !isRecord(value) ||
        !hasExactKeys(value, [
          "title",
          "description",
          "skillIds",
          "dependsOn",
        ])
      ) {
        throw new Error(`Format invalide pour l'étape ${index + 1}.`);
      }

      if (
        !Array.isArray(value.skillIds) ||
        value.skillIds.length > 10 ||
        !value.skillIds.every(
          (id) =>
            typeof id === "string" &&
            id.trim().length > 0 &&
            allowedSkills.has(id)
        ) ||
        new Set(value.skillIds).size !== value.skillIds.length
      ) {
        throw new Error(
          `Compétences non autorisées dans l'étape ${index + 1}.`
        );
      }

      if (
        !Array.isArray(value.dependsOn) ||
        !value.dependsOn.every(
          (dependency) =>
            Number.isInteger(dependency) &&
            dependency >= 0 &&
            dependency < index
        ) ||
        new Set(value.dependsOn).size !== value.dependsOn.length
      ) {
        throw new Error(
          `Dépendances invalides dans l'étape ${index + 1}.`
        );
      }

      return {
        title: readText(value.title, 120),
        description: readText(value.description, 1000),
        skillIds: [...value.skillIds] as string[],
        dependsOn: [...value.dependsOn] as number[],
      };
    }
  );

  return {
    status: "ready",
    plan: {
      title,
      objective,
      clarificationQuestions: [],
      steps,
    },
  };
}
