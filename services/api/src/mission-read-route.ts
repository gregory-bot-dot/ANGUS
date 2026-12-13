
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import {
  getMission,
  listMissions,
  type MissionDatabase,
} from "./mission-store.js";

interface MissionReadEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase & MissionDatabase;
}

const BASE_PATH = "/api/v1/missions";
const MISSION_PATH = /^\/api\/v1\/missions\/([^/]+)$/;

function jsonError(
  code: string,
  message: string,
  status: number
): Response {
  return Response.json(
    { status: "error", code, message },
    { status }
  );
}

export async function handleMissionReadRequest(
  request: Request,
  env: MissionReadEnvironment
): Promise<Response | null> {
  const url = new URL(request.url);
  const isListPath = url.pathname === BASE_PATH;
  const missionMatch = url.pathname.match(MISSION_PATH);

  if (!isListPath && !missionMatch) {
    return null;
  }

  if (request.method !== "GET") {
    return jsonError(
      "METHOD_NOT_ALLOWED",
      "Méthode non autorisée.",
      405
    );
  }

  const identity = await authenticateRequest(request, env);

  if (!identity) {
    return jsonError(
      "UNAUTHORIZED",
      "Authentification requise.",
      401
    );
  }

  let context;

  try {
    context = await buildAuthenticatedContext(
      identity,
      env.DB
    );
  } catch {
    return jsonError(
      "PERMISSIONS_UNAVAILABLE",
      "Impossible de vérifier les permissions.",
      503
    );
  }

  if (!context.permissions.includes("read")) {
    return jsonError(
      "FORBIDDEN",
      "La permission read est nécessaire.",
      403
    );
  }

  try {
    if (isListPath) {
      const missions = await listMissions(
        env.DB,
        identity.userId
      );

      return Response.json({
        status: "success",
        missions,
        metadata: {
          count: missions.length,
          limit: 100,
        },
      });
    }

    let missionId: string;

    try {
      missionId = decodeURIComponent(missionMatch![1]);
    } catch {
      return jsonError(
        "INVALID_MISSION_ID",
        "Identifiant de mission invalide.",
        400
      );
    }

    if (
      !missionId.trim() ||
      missionId.length > 128 ||
      missionId.includes("/")
    ) {
      return jsonError(
        "INVALID_MISSION_ID",
        "Identifiant de mission invalide.",
        400
      );
    }

    const mission = await getMission(
      env.DB,
      identity.userId,
      missionId
    );

    if (!mission) {
      return jsonError(
        "NOT_FOUND",
        "Mission introuvable.",
        404
      );
    }

    return Response.json({
      status: "success",
      mission,
    });
  } catch {
    return jsonError(
      "MISSION_STORAGE_UNAVAILABLE",
      "Impossible de consulter les missions.",
      503
    );
  }
}
