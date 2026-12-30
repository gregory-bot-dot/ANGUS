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


describe("AI Hub public API routing", () => {
  afterEach(() => vi.unstubAllGlobals());
  const env = { AI_HUB_API_URL: "https://ai-hub.example", AI_HUB_SERVICE_TOKEN: "test-token" };

  it.each([
    ["Recherche Wikipedia sur la Lune", "wikipedia", {query:"la Lune",language:"fr",limit:3}],
    ["Wikidata sur Mars", "wikidata", {query:"Mars",language:"fr",limit:3}],
    ["Articles scientifiques sur les marées", "crossref", {query:"les marées",limit:3}],
    ["Prépublications sur la mécanique orbitale", "arxiv", {query:"la mécanique orbitale",limit:3}],
    ["Études biomédicales sur le sommeil", "europe-pmc", {query:"le sommeil",limit:3}],
    ["Quels sont les derniers séismes ?", "usgs", {limit:5}],
    ["Jours fériés en France 2027", "nager-date", {country_code:"FR",year:2027}],
    ["Vacances scolaires zone B 2026-2027", "education", {zone:"B",school_year:"2026-2027"}],
    ["Code postal de Rennes", "api-geo", {query:"Rennes",limit:5}],
    ["Convertis 100 EUR en USD", "frankfurter", {from:"EUR",to:"USD"}],
  ] as const)("sélectionne l'adaptateur et les paramètres : %s", async (message, key, payload) => {
    const id = "owner:builtin:public-api-" + key;
    const calls: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/services")) return Response.json({services:[{id,name:key}]});
      calls.push(JSON.parse(String(init?.body)));
      expect(init?.redirect).toBe("manual");
      return Response.json({success:true,service:key,results:[{title:"Test",url:"https://example.org/source"}]});
    }));
    const result = await buildAIHubServiceContext(message, env);
    expect(calls).toEqual([{service_id:id,...payload}]);
    expect(result).toContain("https://example.org/source");
  });

  it.each([
    {services:[]},
    {services:[{id:"other-manual",name:"Wikipedia"}]},
    {services:[
      {id:"a:builtin:public-api-wikipedia",name:"Wikipedia"},
      {id:"b:builtin:public-api-wikipedia",name:"Wikipedia"},
    ]},
  ])("ne lance aucun service absent ou ambigu", async ({services}) => {
    const mock = vi.fn(async () => Response.json({services}));
    vi.stubGlobal("fetch", mock);
    const result = await buildAIHubServiceContext("Wikipedia sur la Lune", env);
    expect(mock).toHaveBeenCalledTimes(1);
    expect(result).toContain("Aucun appel effectué");
  });

  it("n'effectue aucun appel lorsque la demande est sans rapport", async () => {
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);
    expect(await buildAIHubServiceContext("Bonjour Angus",env)).toBe("");
    expect(await buildAIHubServiceContext("Wikipedia",env)).toBe("");
    expect(mock).not.toHaveBeenCalled();
  });

  it("ne relance pas le service lorsque le quota est atteint", async () => {
    const id = "owner:builtin:public-api-wikipedia";
    const mock = vi.fn(async (url: string) => url.endsWith("/services")
      ? Response.json({services:[{id,name:"Wikipedia"}]})
      : new Response("",{status:429}));
    vi.stubGlobal("fetch", mock);
    const result = await buildAIHubServiceContext("Wikipedia sur la Lune", env);
    expect(mock).toHaveBeenCalledTimes(2);
    expect(result).toContain("429");
  });
});
