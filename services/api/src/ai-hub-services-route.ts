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
  if (
    request.method !== "GET" ||
    url.pathname !== "/api/v1/integrations/ai-hub/services"
  ) {
    return null;
  }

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
    if (target.protocol !== "https:") {
      throw new Error("AI HUB URL must use HTTPS");
    }
    const upstream = await fetch(target, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });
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
