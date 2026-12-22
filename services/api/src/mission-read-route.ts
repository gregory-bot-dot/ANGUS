
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import {
  getMission,
  listMissions,
  deleteMission,
  deleteAllMissions,
  type MissionDatabase,
} from "./mission-store.js";
import {
  listMissionEvents,
  type MissionEventDatabase,
} from "./mission-event-store.js";
import {
  listMissionStepEvents,
  type MissionStepEventDatabase,
} from "./mission-step-event-store.js";
import {
  getReadyMissionStepIds,
  selectNextMissionAction,
  calculateMissionProgress,
} from "../../../packages/core/src/index.js";

interface MissionReadEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase
    & MissionDatabase
    & MissionEventDatabase
    & MissionStepEventDatabase
    & Parameters<typeof deleteMission>[0];
}

const BASE_PATH = "/api/v1/missions";
const MISSION_PATH = /^\/api\/v1\/missions\/(?!plan$)([^/]+)$/;
const MISSION_EVENTS_PATH =
  /^\/api\/v1\/missions\/([^/]+)\/events$/;

const DEFAULT_EVENT_LIMIT = 100;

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
  const eventsMatch = url.pathname.match(MISSION_EVENTS_PATH);

  if (!isListPath && !missionMatch && !eventsMatch) {
    return null;
  }

  if (request.method !== "GET" && request.method !== "DELETE") {
    return jsonError("METHOD_NOT_ALLOWED", "Méthode non autorisée.", 405);
  }
  if (request.method === "DELETE" && eventsMatch) {
    return jsonError("METHOD_NOT_ALLOWED", "Suppression de cet historique non autorisée.", 405);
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

  if (request.method === "DELETE") {
    if (!context.permissions.includes("modify")) {
      return jsonError("FORBIDDEN", "La permission modify est nécessaire pour supprimer l'historique.", 403);
    }
    try {
      if (isListPath) {
        const result = await deleteAllMissions(env.DB, identity.userId);
        return Response.json({ status: "success", ...result });
      }
      let missionId: string;
      try {
        missionId = decodeURIComponent(missionMatch![1]);
      } catch {
        return jsonError("INVALID_MISSION_ID", "Identifiant de mission invalide.", 400);
      }
      const result = await deleteMission(env.DB, identity.userId, missionId);
      if (result === "not_found") return jsonError("NOT_FOUND", "Mission introuvable.", 404);
      if (result === "running") return jsonError("MISSION_RUNNING", "Cette mission est en cours et ne peut pas être supprimée.", 409);
      return Response.json({ status: "success", deleted: 1 });
    } catch {
      return jsonError("MISSION_DELETE_FAILED", "Impossible de supprimer l'historique des missions.", 503);
    }
  }

  if (!context.permissions.includes("read")) {
    return jsonError("FORBIDDEN", "La permission read est nécessaire.", 403);
  }

  try {
        if (isListPath) {
      const rawProjectId = url.searchParams.get("projectId");
      let projectId: string | undefined;

      if (rawProjectId !== null) {
        projectId = rawProjectId.trim();
        if (!projectId || projectId.length > 128 || projectId.includes("/")) {
          return jsonError(
            "INVALID_PROJECT_ID",
            "Identifiant de projet invalide.",
            400
          );
        }
      }

      const missions = await listMissions(
        env.DB,
        identity.userId,
        projectId
      );

      const missionsWithProgress = missions.map(
        (mission) => ({
          ...mission,
          nextAction: selectNextMissionAction(mission),
          readyStepIds: getReadyMissionStepIds(mission),
          progress: calculateMissionProgress(mission),
        })
      );

      return Response.json({
        status: "success",
        missions: missionsWithProgress,
        metadata: {
          count: missions.length,
          limit: 100,
        },
      });
    }

    let missionId: string;

    try {
      missionId = decodeURIComponent(
        (eventsMatch ?? missionMatch)![1]
      );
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

    let limit = DEFAULT_EVENT_LIMIT;

    if (eventsMatch) {
      const rawLimit = url.searchParams.get("limit");

      if (rawLimit !== null) {
        if (!/^\d+$/.test(rawLimit)) {
          return jsonError(
            "INVALID_LIMIT",
            "La limite doit être un nombre entier entre 1 et 100.",
            400
          );
        }

        limit = Number(rawLimit);

        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
          return jsonError(
            "INVALID_LIMIT",
            "La limite doit être comprise entre 1 et 100.",
            400
          );
        }
      }
    }

    const [events, stepEvents] = await Promise.all([
      listMissionEvents(
        env.DB,
        identity.userId,
        missionId,
        limit
      ),
      listMissionStepEvents(
        env.DB,
        identity.userId,
        missionId,
        limit
      ),
    ]);

    if (eventsMatch) {
      return Response.json({
        status: "success",
        missionId,
        events,
        stepEvents,
        metadata: {
          count: events.length,
          stepEventCount: stepEvents.length,
          limit,
        },
      });
    }

    return Response.json({
      status: "success",
      mission,
      nextAction: selectNextMissionAction(mission),
      readyStepIds: getReadyMissionStepIds(mission),
      progress: calculateMissionProgress(mission),
      events,
      stepEvents,
      metadata: {
        eventCount: events.length,
        stepEventCount: stepEvents.length,
        eventLimit: DEFAULT_EVENT_LIMIT,
      },
    });
  } catch {
    return jsonError(
      "MISSION_STORAGE_UNAVAILABLE",
      "Impossible de consulter les missions.",
      503
    );
  }
}
