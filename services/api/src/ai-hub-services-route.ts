import { authenticateRequest } from "./auth.js";

interface AiHubServicesEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  AI_HUB_SERVICES_URL?: string;
  AI_HUB_SERVICE_TOKEN?: string;
}

export async function handleAiHubServicesRequest(
  request: Request,
  env: AiHubServicesEnvironment
): Promise<Response | null> {
  const url = new URL(request.url);
  const listPath = "/api/v1/integrations/ai-hub/services";
  const executePath = listPath + "/execute";
  if (
    !((request.method === "GET" && url.pathname === listPath) ||
      (request.method === "POST" && url.pathname === executePath))
  ) return null;

  if (!(await authenticateRequest(request, env))) {
    return Response.json(
      { status: "error", code: "UNAUTHORIZED", message: "Authentification requise." },
      { status: 401 }
    );
  }

  const serviceUrl = env.AI_HUB_SERVICES_URL?.trim();
  const token = env.AI_HUB_SERVICE_TOKEN?.trim();
  if (!serviceUrl || !token) {
    return Response.json(
      { status: "error", code: "AI_HUB_NOT_CONFIGURED", message: "La connexion AI HUB n'est pas configurée." },
      { status: 503 }
    );
  }

  try {
    const target = new URL(serviceUrl);
    if (target.protocol !== "https:" || !target.pathname.endsWith("/api/v1/apps/angus/services")) {
      throw new Error("AI HUB URL invalide");
    }
    if (request.method === "POST") target.pathname += "/execute";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let upstream: Response;
    try {
      upstream = await fetch(target, {
        method: request.method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          ...(request.method === "POST" ? { "Content-Type": "application/json" } : {}),
        },
        ...(request.method === "POST" ? { body: await request.text() } : {}),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") ?? "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json(
      { status: "error", code: "AI_HUB_UNAVAILABLE", message: "AI HUB est momentanément inaccessible." },
      { status: 502 }
    );
  }
}
