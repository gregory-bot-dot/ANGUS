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
          results: [
            { city: ["Saint-Denis"], postcode: ["97400"], latitude: -20.900081, longitude: 55.548229 },
            { city: ["Rennes"], postcode: ["35000"], latitude: 48.1113, longitude: -1.6800 },
          ],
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

  it("ignore un résultat IGN de La Réunion et sélectionne la commune exacte", async () => {
    const requests: Array<{ body?: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
      requests.push({ body });
      if (String(_input).endsWith("/api/v1/apps/angus/services")) {
        return new Response(JSON.stringify({ services: [
          { id: "ign-service", name: "Géoplateforme IGN" },
          { id: "weather-service", name: "Open-Meteo" },
        ] }), { status: 200 });
      }
      if (body?.service_id === "ign-service") {
        return new Response(JSON.stringify({ results: [
          { city: ["Saint-Denis"], postcode: ["97400"], latitude: -20.900081, longitude: 55.548229 },
          { city: ["Rennes"], postcode: ["35000"], latitude: 48.1113, longitude: -1.6800 },
        ] }), { status: 200 });
      }
      return new Response(JSON.stringify({ daily: { temperature_2m_max: [12] } }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const context = await buildAIHubServiceContext("Prévisions météo pour Rennes demain", {
      AI_HUB_API_URL: "https://ai-hub.example",
      AI_HUB_SERVICE_TOKEN: "test-token",
    });

    expect(requests[2]?.body).toMatchObject({
      service_id: "weather-service",
      latitude: 48.1113,
      longitude: -1.68,
    });
    expect(requests[2]?.body).not.toMatchObject({
      latitude: -20.900081,
      longitude: 55.548229,
    });
    expect(context).toContain("48.1113");
  });

  it("n'appelle pas Open-Meteo si IGN ne retourne pas la commune demandée", async () => {
    const requests: Array<{ body?: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
      requests.push({ body });
      if (String(_input).endsWith("/api/v1/apps/angus/services")) {
        return new Response(JSON.stringify({ services: [
          { id: "ign-service", name: "Géoplateforme IGN" },
          { id: "weather-service", name: "Open-Meteo" },
        ] }), { status: 200 });
      }
      return new Response(JSON.stringify({ results: [
        { city: ["Saint-Denis"], postcode: ["97400"], latitude: -20.900081, longitude: 55.548229 },
      ] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const context = await buildAIHubServiceContext("Prévisions météo pour Rennes demain", {
      AI_HUB_API_URL: "https://ai-hub.example",
      AI_HUB_SERVICE_TOKEN: "test-token",
    });

    expect(requests).toHaveLength(2);
    expect(context).toContain("aucun résultat IGN avec une commune exactement égale");
    expect(context).toContain("Aucun appel Open-Meteo n'a été effectué");
  });
});
