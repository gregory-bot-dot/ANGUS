import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import { getMission, type MissionDatabase } from "./mission-store.js";
import { transitionMissionStep, type MissionStepDatabase } from "./mission-step-store.js";

interface MissionInputEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase & MissionDatabase & MissionStepDatabase;
}

const ROUTE_PATTERN = /^\/api\/v1\/missions\/([^/]+)\/steps\/([^/]+)\/answer$/;

function jsonError(code: string, message: string, status: number): Response {
  return Response.json({ status: "error", code, message }, { status });
}

export async function handleMissionInputRequest(
  request: Request,
  env: MissionInputEnvironment
): Promise<Response | null> {
  const match = new URL(request.url).pathname.match(ROUTE_PATTERN);
  if (!match) return null;
  if (request.method !== "POST") {
    return jsonError("METHOD_NOT_ALLOWED", "Méthode non autorisée.", 405);
  }

  let missionId: string;
  let stepId: string;
  try {
    missionId = decodeURIComponent(match[1]);
    stepId = decodeURIComponent(match[2]);
  } catch {
    return jsonError("INVALID_IDENTIFIER", "Identifiant invalide.", 400);
  }
  if (!missionId.trim() || missionId.length > 128 || missionId.includes("/") ||
      !stepId.trim() || stepId.length > 128 || stepId.includes("/")) {
    return jsonError("INVALID_IDENTIFIER", "Identifiant invalide.", 400);
  }

  const identity = await authenticateRequest(request, env);
  if (!identity) return jsonError("UNAUTHORIZED", "Authentification requise.", 401);

  let context;
  try {
    context = await buildAuthenticatedContext(identity, env.DB);
  } catch {
    return jsonError("PERMISSIONS_UNAVAILABLE", "Impossible de vérifier les permissions.", 503);
  }
  if (!context.permissions.includes("read") || !context.permissions.includes("prepare")) {
    return jsonError("FORBIDDEN", "Les permissions read et prepare sont nécessaires.", 403);
  }

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 16000) return jsonError("PAYLOAD_TOO_LARGE", "Réponses trop volumineuses.", 413);
    body = JSON.parse(raw);
  } catch {
    return jsonError("INVALID_JSON", "Corps JSON invalide.", 400);
  }
  if (!body || typeof body !== "object" || !("answers" in body) ||
      !body.answers || typeof body.answers !== "object" || Array.isArray(body.answers)) {
    return jsonError("INVALID_ANSWERS", "Les réponses sont invalides.", 400);
  }

  const answers = body.answers as Record<string, unknown>;
  const keys = Object.keys(answers);
  if (keys.length === 0 || keys.length > 12 ||
      keys.some((key) => !/^\d{1,2}$/.test(key)) ||
      Object.values(answers).some((value) =>
        typeof value !== "string" || !value.trim() || value.length > 2000
      )) {
    return jsonError("INVALID_ANSWERS", "Chaque question doit recevoir une réponse valide.", 400);
  }

  try {
    const mission = await getMission(env.DB, identity.userId, missionId);
    if (!mission) return jsonError("NOT_FOUND", "Mission introuvable.", 404);
    const matches = mission.steps.filter((step) => step.id === stepId);
    if (matches.length !== 1 || matches[0].missionId !== missionId) {
      return jsonError("STEP_NOT_FOUND", "Étape introuvable.", 404);
    }
    const step = matches[0];
    if (step.status !== "needs_input" || !Array.isArray(step.questions) ||
        step.questions.length !== keys.length ||
        step.questions.some((_question, index) => !Object.prototype.hasOwnProperty.call(answers, String(index)))) {
      return jsonError("INPUT_NOT_PENDING", "Cette étape n'attend pas ces réponses ou certaines réponses manquent.", 409);
    }
    const result = await transitionMissionStep(env.DB, {
      missionId,
      stepId,
      userId: identity.userId,
      transition: "provide_input",
      answers: Object.fromEntries(
        step.questions.map((_question, index) => [String(index), answers[String(index)] as string])
      ),
    });
    if (result.status !== "updated") {
      return jsonError("INPUT_CONFLICT", "Les réponses n'ont pas pu être enregistrées. Actualise la mission.", 409);
    }
    const updatedMission = await getMission(env.DB, identity.userId, missionId);
    return Response.json({ status: "success", mission: updatedMission, outcome: "input_received" });
  } catch {
    return jsonError("MISSION_INPUT_FAILED", "Impossible d'enregistrer les réponses.", 500);
  }
}
