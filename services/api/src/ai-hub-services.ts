interface AIHubServiceEnvironment {
  AI_HUB_API_URL?: string;
  AI_HUB_SERVICE_TOKEN?: string;
}
type AIHubService = { id: string; name: string };
async function callAIHubService(
  baseUrl: string,
  token: string,
  serviceId: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const response = await fetch(
    baseUrl.replace(/\/$/, "") + "/api/v1/apps/angus/services/execute",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ service_id: serviceId, ...payload }),
      signal: AbortSignal.timeout(12000),
    }
  );
  console.info("[AI_HUB_SERVICES] execute", { serviceId, status: response.status });
  if (!response.ok) throw new Error("AI_HUB_SERVICE_" + response.status);
  return await response.json() as Record<string, unknown>;
}
function extractServiceLocation(message: string): string {
  const townHall = message.match(/(?:mairie|hôtel de ville|hotel de ville)\s+(?:de|du|d')\s+(?:la ville de\s+)?([^,.?!;]+)/i);
  const match = townHall ?? message.match(/(?:^|\s)(?:à|dans|vers|près de)\s+([^,.?!;]+)/i);
  return match?.[1]?.trim().replace(/\s*[\[(].*$/, "").replace(/\s+(?:via|avec|en\s+utilisant|en\s+passant\s+par|en\s+citant)\b.*$/i, "").replace(/\s+(?:demain|aujourd'hui|aujourd’hui|ce\s+soir|cette\s+nuit|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche).*$/i, "").trim().slice(0, 120) ?? "";
}
export async function buildAIHubServiceContext(
  message: string,
  env: AIHubServiceEnvironment
): Promise<string> {
  const weatherIntent = /météo|temps qu[’']il fait|prévisions?|température|pleuv(r|oir)|quel\s+temps|temps\s+(?:fera|prévu)/i.test(message);
  const foodIntent = /nutri.?score|code.?barres|composition|ingrédients|allergènes|valeurs nutritionnelles/i.test(message) || /\b\d{8,14}\b/.test(message);
  const geoIntent = /mairie|hôtel de ville|hotel de ville|coordonnées(?:\s+GPS)?|coordonnees(?:\s+GPS)?|latitude|longitude|géocode|géolocalise|adresse(?: exacte)?|où se trouve/i.test(message);
  if (!weatherIntent && !foodIntent && !geoIntent) return "";
  if (!env.AI_HUB_API_URL || !env.AI_HUB_SERVICE_TOKEN) {
    console.error("[AI_HUB_SERVICES] configuration missing", {
      apiUrlConfigured: Boolean(env.AI_HUB_API_URL),
      tokenConfigured: Boolean(env.AI_HUB_SERVICE_TOKEN),
    });
    return "DIAGNOSTIC SERVICE AI HUB : configuration ANGUS incomplète (URL ou jeton absent).";
  }
  try {
    const headers = { Authorization: "Bearer " + env.AI_HUB_SERVICE_TOKEN };
    const serviceListUrl = env.AI_HUB_API_URL.replace(/\/$/, "") + "/api/v1/apps/angus/services";
    console.info("[AI_HUB_SERVICES] service list request", { url: serviceListUrl });
    const listResponse = await fetch(
      serviceListUrl,
      { headers, signal: AbortSignal.timeout(8000) }
    );
    console.info("[AI_HUB_SERVICES] service list", { status: listResponse.status });
    if (!listResponse.ok) {
      const errorBody = (await listResponse.text()).slice(0, 500);
      console.error("[AI_HUB_SERVICES] service list error body", {
        status: listResponse.status,
        body: errorBody,
      });
      return "DIAGNOSTIC MÉTÉO : AI HUB refuse la liste des services (HTTP " + listResponse.status + "). " + errorBody;
    }
    const listed = await listResponse.json() as { services?: AIHubService[] };
    const services = listed.services ?? [];
    console.info("[AI_HUB_SERVICES] authorized services", {
      count: services.length,
      names: services.map(service => service.name),
    });
    const find = (part: string) => services.find(service =>
      service.name.toLowerCase().includes(part)
    );
    const parts: string[] = [];
    if (weatherIntent) {
      const missing = [!find("géoplateforme") && !find("geoplateforme") && !find("ign") ? "IGN" : "", !find("open-meteo") && !find("open meteo") ? "Open-Meteo" : ""].filter(Boolean);
      if (missing.length) return "DIAGNOSTIC MÉTÉO : service(s) non autorisé(s) ou non listé(s) dans AI HUB : " + missing.join(", ") + ".";
    }
    const ign = find("géoplateforme") ?? find("geoplateforme") ?? find("ign");
    const location = extractServiceLocation(message);
    console.info("[AI_HUB_SERVICES] weather request", { weatherIntent, location });
    const poiCategory = /mairie|hôtel de ville|hotel de ville/i.test(message) ? "mairie" : "";
    if ((weatherIntent || geoIntent) && ign && location) {
      const ignQuery = poiCategory ? "mairie " + location : location;
      const ignPayload = poiCategory
        ? { query: ignQuery, index: "poi", category: poiCategory }
        : { query: location, index: "address" };
      console.info("[AI_HUB_SERVICES] IGN search", { query: poiCategory ? ignQuery : location, location, index: poiCategory ? "poi" : "address", category: poiCategory || null });
      const place = await callAIHubService(env.AI_HUB_API_URL, env.AI_HUB_SERVICE_TOKEN, ign.id, ignPayload);
      if (weatherIntent) {
        const match = (place.results as Array<Record<string, unknown>> | undefined)?.[0];
        const weather = find("open-meteo") ?? find("open meteo");
        if (match && weather && typeof match.latitude === "number" && typeof match.longitude === "number") {
          const forecast = await callAIHubService(env.AI_HUB_API_URL, env.AI_HUB_SERVICE_TOKEN, weather.id, {
            latitude: match.latitude,
            longitude: match.longitude,
            forecast_days: 3,
          });
          parts.push("DONNÉES MÉTÉO OPEN-METEO POUR " + String(match.label ?? location) + ": " + JSON.stringify(forecast));
        } else {
          parts.push("DIAGNOSTIC MÉTÉO : IGN n'a retourné aucune coordonnée exploitable pour « " + location + " ». Réponse IGN : " + JSON.stringify(place));
        }
      } else {
        parts.push("RÉSULTAT DE GÉOCODAGE IGN: " + JSON.stringify(place));
      }
    } else if (weatherIntent) {
      parts.push("DIAGNOSTIC MÉTÉO : impossible d'extraire la ville depuis la question. Lieu extrait : « " + location + " ».");
    }
    if (foodIntent) {
      const food = find("open food facts") ?? find("openfoodfacts");
      if (food) {
        const barcode = message.match(/\b\d{8,14}\b/)?.[0];
        const result = await callAIHubService(env.AI_HUB_API_URL, env.AI_HUB_SERVICE_TOKEN, food.id,
          barcode ? { barcode } : { query: message.slice(0, 120) });
        parts.push("INFORMATIONS OPEN FOOD FACTS: " + JSON.stringify(result));
      }
    }
    return parts.length
      ? "Données récupérées via les services autorisés d'AI HUB. Utilise-les comme sources factuelles et signale si une donnée manque.\n" + parts.join("\n")
      : "";
  } catch (error) {
    const reason = error instanceof Error ? error.message : "erreur inconnue";
    console.error("[AI_HUB_SERVICES] request failed", { reason });
    return "DIAGNOSTIC SERVICE AI HUB : l'appel a échoué (" + reason + "). N'invente aucune donnée issue de ce service.";
  }
}
