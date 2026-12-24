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
  if (!response.ok) throw new Error("AI_HUB_SERVICE_" + response.status);
  return await response.json() as Record<string, unknown>;
}
function extractServiceLocation(message: string): string {
  const match = message.match(/\b(?:à|dans|vers|près de)\s+([^,.?!;]+)/i);
  return match?.[1]?.trim().replace(/\\s+(?:demain|aujourd'hui|aujourd’hui|ce\\s+soir|cette\\s+nuit|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche).*$/i, "").slice(0, 120) ?? "";
}
export async function buildAIHubServiceContext(
  message: string,
  env: AIHubServiceEnvironment
): Promise<string> {
  if (!env.AI_HUB_API_URL || !env.AI_HUB_SERVICE_TOKEN) return "";
  const weatherIntent = /météo|temps qu[’\']il fait|prévisions?|température|pleuv(r|oir)|quel\s+temps|temps\s+(?:fera|prévu)/i.test(message);
  const foodIntent = /nutri.?score|code.?barres|composition|ingrédients|allergènes|valeurs nutritionnelles/i.test(message);
  const geoIntent = /coordonnées GPS|géocode|géolocalise|adresse exacte|où se trouve/i.test(message);
  if (!weatherIntent && !foodIntent && !geoIntent) return "";
  try {
    const headers = { Authorization: "Bearer " + env.AI_HUB_SERVICE_TOKEN };
    const listResponse = await fetch(
      env.AI_HUB_API_URL.replace(/\/$/, "") + "/api/v1/apps/angus/services",
      { headers, signal: AbortSignal.timeout(8000) }
    );
    if (!listResponse.ok) return "DIAGNOSTIC MÉTÉO : AI HUB refuse la liste des services (HTTP " + listResponse.status + ").";
    const listed = await listResponse.json() as { services?: AIHubService[] };
    const services = listed.services ?? [];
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
    if ((weatherIntent || geoIntent) && ign && location) {
      const place = await callAIHubService(env.AI_HUB_API_URL, env.AI_HUB_SERVICE_TOKEN, ign.id, { query: location });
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
    return "DIAGNOSTIC SERVICE AI HUB : l'appel a échoué (" + reason + "). N'invente aucune donnée issue de ce service.";
  }
}
