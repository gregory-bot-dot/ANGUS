
import type { Project, ProjectStatus } from "../../../packages/contracts/src/index.js";
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import {
  getProject,
  listProjects,
  saveProject,
  updateProject,
  type ProjectDatabase,
} from "./project-store.js";

interface ProjectRouteEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase & ProjectDatabase;
}

const BASE_PATH = "/api/v1/projects";
const PROJECT_PATH = /^\/api\/v1\/projects\/([^/]+)$/;
const VALID_STATUSES: ProjectStatus[] = [
  "active",
  "paused",
  "completed",
  "archived",
];
const MAX_BODY_BYTES = 16 * 1024;

function jsonError(code: string, message: string, status: number): Response {
  return Response.json({ status: "error", code, message }, { status });
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

function parseProjectId(raw: string): string | null {
  try {
    const id = decodeURIComponent(raw);
    return id.trim() && id.length <= 128 && !id.includes("/") ? id : null;
  } catch {
    return null;
  }
}

export async function handleProjectRequest(
  request: Request,
  env: ProjectRouteEnvironment
): Promise<Response | null> {
  const url = new URL(request.url);
  const isListPath = url.pathname === BASE_PATH;
  const projectMatch = url.pathname.match(PROJECT_PATH);

  if (!isListPath && !projectMatch) return null;

  const method = request.method;
  if (
    (isListPath && method !== "GET" && method !== "POST") ||
    (projectMatch && method !== "GET" && method !== "PUT")
  ) {
    return jsonError("METHOD_NOT_ALLOWED", "Méthode non autorisée.", 405);
  }

  const identity = await authenticateRequest(request, env);
  if (!identity) {
    return jsonError("UNAUTHORIZED", "Authentification requise.", 401);
  }

  let context;
  try {
    context = await buildAuthenticatedContext(identity, env.DB);
  } catch {
    return jsonError(
      "PERMISSIONS_UNAVAILABLE",
      "Impossible de vérifier les permissions.",
      503
    );
  }

  const requiredPermission = method === "GET" ? "read" : "modify";
  if (!context.permissions.includes(requiredPermission)) {
    return jsonError(
      "FORBIDDEN",
      `La permission ${requiredPermission} est nécessaire.`,
      403
    );
  }

  try {
    if (method === "GET" && isListPath) {
      const projects = await listProjects(env.DB, identity.userId);
      return Response.json({
        status: "success",
        projects,
        metadata: { count: projects.length, limit: 100 },
      });
    }

    if (projectMatch && method === "GET") {
      const projectId = parseProjectId(projectMatch[1]);
      if (!projectId) {
        return jsonError("INVALID_PROJECT_ID", "Identifiant de projet invalide.", 400);
      }
      const project = await getProject(env.DB, identity.userId, projectId);
      if (!project) {
        return jsonError("NOT_FOUND", "Projet introuvable.", 404);
      }
      return Response.json({ status: "success", project });
    }

    const input = await readJson(request);
    if (!input) {
      return jsonError("INVALID_REQUEST", "Corps JSON invalide ou trop volumineux.", 400);
    }

    if (
      typeof input.name !== "string" ||
      !input.name.trim() ||
      input.name.trim().length > 160
    ) {
      return jsonError("INVALID_PROJECT", "Un nom de projet valide (160 caractères maximum) est requis.", 400);
    }

    const description = input.description === undefined ? "" : input.description;
    if (typeof description !== "string" || description.length > 4000) {
      return jsonError("INVALID_PROJECT", "La description doit contenir au maximum 4 000 caractères.", 400);
    }

    if (method === "POST") {
      const now = new Date().toISOString();
      const project: Project = {
        id: crypto.randomUUID(),
        userId: identity.userId,
        name: input.name.trim(),
        description,
        status: "active",
        createdAt: now,
        updatedAt: now,
      };
      await saveProject(env.DB, identity.userId, project);
      return Response.json({ status: "success", project }, { status: 201 });
    }

    const projectId = parseProjectId(projectMatch![1]);
    if (!projectId) {
      return jsonError("INVALID_PROJECT_ID", "Identifiant de projet invalide.", 400);
    }

    const existing = await getProject(env.DB, identity.userId, projectId);
    if (!existing) {
      return jsonError("NOT_FOUND", "Projet introuvable.", 404);
    }

    const status = input.status === undefined ? existing.status : input.status;
    if (typeof status !== "string" || !VALID_STATUSES.includes(status as ProjectStatus)) {
      return jsonError("INVALID_PROJECT", "Statut de projet invalide.", 400);
    }

    const project: Project = {
      ...existing,
      name: input.name.trim(),
      description,
      status: status as ProjectStatus,
      updatedAt: new Date().toISOString(),
    };
    const result = await updateProject(env.DB, identity.userId, project);
    if (result.status === "not_found") {
      return jsonError("NOT_FOUND", "Projet introuvable.", 404);
    }
    return Response.json({ status: "success", project });
  } catch {
    return jsonError(
      "PROJECT_STORAGE_UNAVAILABLE",
      "Impossible de traiter les projets pour le moment.",
      503
    );
  }
}
