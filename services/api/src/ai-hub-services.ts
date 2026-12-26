interface AIHubServiceEnvironment {
  AI_HUB_API_URL?: string;
  AI_HUB_SERVICE_TOKEN?: string;
}
type AIHubService = {
  id: string;
  name: string;
  description?: string;
  category?: string;
  input_schema?: unknown;
  parameters?: unknown;
  documentation_url?: string;
};

export async function buildAIHubMissionPlanningContext(
  message: string,
  env: AIHubServiceEnvironment
): Promise<string> {
  const localNow = new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "full",
    timeStyle: "long",
    timeZone: "Europe/Paris",
  }).format(new Date());
  const defaults = [
    "OBJECTIF ORIGINAL : " + message.trim().slice(0, 2000),
    "DATE ET HEURE DE RÉFÉRENCE : " + localNow + " (Europe/Paris).",
    "Interprète « aujourd'hui », « demain » et les jours relatifs avec cette date locale.",
    "Pour une ville nommée, utilise le géocodage disponible : ne demande pas ses coordonnées GPS.",
    "Par défaut, températures en °C et vent en km/h ; respecte toute unité explicitement demandée.",
    "Ne demande une précision que si elle est réellement indispensable et impossible à déduire.",
  ];
  if (!env.AI_HUB_API_URL || !env.AI_HUB_SERVICE_TOKEN) {
    return defaults.concat([
      "REGISTRE AI HUB : indisponible (configuration absente). Ne prétends pas qu'un service externe est autorisé.",
    ]).join("\n");
  }
  try {
    const response = await fetch(
      env.AI_HUB_API_URL.replace(/\/+$/, "") + "/api/v1/apps/angus/services",
      {
        headers: { Authorization: "Bearer " + env.AI_HUB_SERVICE_TOKEN },
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!response.ok) {
      return defaults.concat([
        "REGISTRE AI HUB : non vérifié (HTTP " + response.status + "). N'invente ni service autorisé ni schéma d'entrée.",
      ]).join("\n");
    }
    const listed = await response.json() as { services?: AIHubService[] };
    const services = listed.services ?? [];
    const descriptions = services.map((service) => {
      const details = [
        service.description,
        service.category ? "Catégorie : " + service.category : "",
        service.input_schema ? "Schéma d'entrée : " + JSON.stringify(service.input_schema).slice(0, 2500) : "",
        service.parameters ? "Paramètres : " + JSON.stringify(service.parameters).slice(0, 2500) : "",
        service.documentation_url ? "Documentation : " + service.documentation_url : "",
      ].filter(Boolean);
      return "- " + service.name + (details.length ? " — " + details.join(" ; ") : "");
    });
    const has = (part: string) => services.some((service) =>
      service.name.toLowerCase().includes(part)
    );
    const contracts: string[] = [];
    if (has("open-meteo") || has("open meteo")) {
      contracts.push(
        "Open-Meteo (autorisé) : prévisions journalières. Champs officiels à exploiter : temperature_2m_min, temperature_2m_max, precipitation_probability_max, weather_code, wind_speed_10m_max. Pour une date précise, sélectionner la ligne correspondant exactement à cette date ; ne pas confondre les champs journaliers avec les champs horaires."
      );
    }
    if (has("géoplateforme") || has("geoplateforme") || has("ign")) {
      contracts.push(
        "Géoplateforme IGN (autorisé) : géocoder une ville/adresse avec query et index=address ; rechercher un point d'intérêt avec query, index=poi et category (ex. mairie). Une ville seule suffit pour obtenir ses coordonnées."
      );
    }
    if (has("open food facts") || has("openfoodfacts")) {
      contracts.push(
        "Open Food Facts (autorisé) : utiliser barcode pour un code-barres numérique ; sinon utiliser query pour rechercher un produit."
      );
    }
    return defaults.concat([
      "SERVICES AI HUB AUTORISÉS POUR ANGUS :",
      descriptions.length ? descriptions.join("\n") : "Aucun service n'est actuellement autorisé.",
      "CONTRATS DE SERVICE CONNUS :",
      contracts.length ? contracts.join("\n") : "Aucun contrat spécifique connu. N'invente pas les paramètres d'une API ; suis uniquement le schéma fourni par le registre.",
      "Planifie l'utilisation des services autorisés directement dans les étapes pertinentes. Ne demande pas à l'utilisateur de choisir le service ou de fournir des paramètres techniques.",
    ]).join("\n");
  } catch (error) {
    const reason = error instanceof Error ? error.message : "erreur inconnue";
    console.error("[AI_HUB_SERVICES] mission planning context failed", { reason });
    return defaults.concat([
      "REGISTRE AI HUB : impossible à consulter. Ne prétends pas avoir vérifié les autorisations ou les schémas.",
    ]).join("\n");
  }
}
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
  const match = townHall ?? message.match(/(?:^|\s)(?:à|dans|vers|près de|pour)\s+(?:(?:la|le)\s+ville\s+de\s+)?([^,.?!;]+)/i);
  return match?.[1]?.trim().replace(/\s*[\[(].*$/, "").replace(/\s+(?:via|avec|en\s+utilisant|en\s+passant\s+par|en\s+citant)\b.*$/i, "").replace(/\s+(?:demain|aujourd'hui|aujourd’hui|ce\s+soir|cette\s+nuit|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche).*$/i, "").trim().slice(0, 120) ?? "";
}
function normalizePlaceName(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function findMatchingCityResult(
  results: Array<Record<string, unknown>>,
  location: string
): Record<string, unknown> | undefined {
  const expected = normalizePlaceName(location);
  return results.find((result) => {
    const rawCities = Array.isArray(result.city) ? result.city : [result.city];
    const cityMatches = rawCities.some((city) =>
      typeof city === "string" && normalizePlaceName(city) === expected
    );
    return cityMatches &&
      typeof result.latitude === "number" &&
      typeof result.longitude === "number" &&
      result.latitude >= -90 && result.latitude <= 90 &&
      result.longitude >= -180 && result.longitude <= 180;
  });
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
        const results = Array.isArray(place.results)
          ? place.results as Array<Record<string, unknown>>
          : [];
        const match = findMatchingCityResult(results, location);
        const weather = find("open-meteo") ?? find("open meteo");
        console.info("[AI_HUB_SERVICES] IGN city match", {
          requestedCity: location,
          matched: Boolean(match),
          candidateCount: results.length,
        });
        parts.push(
          "PREUVE DE GÉOCODAGE — SOURCE EXCLUSIVE GÉOPLATEFORME IGN (index=address), requête « " +
          location + " » : " + JSON.stringify(place)
        );
        if (match && weather && typeof match.latitude === "number" && typeof match.longitude === "number") {
          const forecast = await callAIHubService(env.AI_HUB_API_URL, env.AI_HUB_SERVICE_TOKEN, weather.id, {
            latitude: match.latitude,
            longitude: match.longitude,
            forecast_days: 3,
          });
          parts.push(
            "PRÉVISIONS — SOURCE OPEN-METEO, coordonnées d'entrée issues du résultat IGN ci-dessus (" +
            match.latitude + ", " + match.longitude + ") : " + JSON.stringify(forecast)
          );
        } else {
          parts.push("DIAGNOSTIC MÉTÉO : aucun résultat IGN avec une commune exactement égale à « " + location + " » et des coordonnées valides. Aucun appel Open-Meteo n'a été effectué. Réponse IGN : " + JSON.stringify(place));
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
