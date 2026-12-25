import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAIHubServiceContext } from "./ai-hub-services.js";

describe("AI Hub service location extraction", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    "Prévisions météo pour Rennes demain",
    "Prévisions météo pour la ville de Rennes demain",
  ])("géocode correctement la ville dans : %s", async (message) => {
    const requests: Array<{ url: string; body?: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
      requests.push({ url, body });

      if (url.endsWith("/api/v1/apps/angus/services")) {
        return new Response(JSON.stringify({
          services: [
            { id: "ign-service", name: "Géoplateforme IGN" },
            { id: "weather-service", name: "Open-Meteo" },
          ],
        }), { status: 200 });
      }

      if (body?.service_id === "ign-service") {
        return new Response(JSON.stringify({
          results: [{ latitude: 48.1113, longitude: -1.6800 }],
        }), { status: 200 });
      }

      return new Response(JSON.stringify({ daily: { temperature_2m_max: [12] } }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const context = await buildAIHubServiceContext(message, {
      AI_HUB_API_URL: "https://ai-hub.example",
      AI_HUB_SERVICE_TOKEN: "test-token",
    });

    expect(context).toContain("SOURCE EXCLUSIVE GÉOPLATEFORME IGN");
    expect(requests[1]?.body).toMatchObject({
      service_id: "ign-service",
      query: "Rennes",
      index: "address",
    });
    expect(requests[2]?.body).toMatchObject({
      service_id: "weather-service",
      latitude: 48.1113,
      longitude: -1.68,
    });
  });
});
