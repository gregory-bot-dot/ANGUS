/** A read-only creative endpoint: no assistant tools, history, research or actions. */
type Access = { userId: string; canRead: boolean } | null;
type Completion = { text: string; provider: string; model: string; billingPolicy: string };
export interface StudioTextDependencies {
  authorize(request: Request): Promise<Access>;
  complete(userId: string, message: string): Promise<Completion>;
}
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const error = (code: string, message: string, status: number) => json({ status: "error", code, message }, status);
export async function handleStudioText(request: Request, deps: StudioTextDependencies): Promise<Response> {
  if (request.method !== "POST") return error("METHOD_NOT_ALLOWED", "Méthode refusée.", 405);
  let auth: Access;
  try { auth = await deps.authorize(request); }
  catch { return error("PERMISSIONS_UNAVAILABLE", "Impossible de vérifier les permissions ANGUS.", 503); }
  if (!auth) return error("UNAUTHORIZED", "Connecte ANGUS.", 401);
  if (!auth.canRead) return error("FORBIDDEN", "Permission de lecture ANGUS manquante.", 403);
  let data: unknown;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 24000) return error("INVALID_REQUEST", "Demande trop volumineuse.", 413);
    data = JSON.parse(raw);
  } catch { return error("INVALID_REQUEST", "Demande JSON invalide.", 400); }
  if (!data || typeof data !== "object" || Array.isArray(data)) return error("INVALID_REQUEST", "Demande invalide.", 400);
  const input = data as Record<string, unknown>;
  if (Object.keys(input).some(k => k !== "system" && k !== "user") ||
      typeof input.system !== "string" || !input.system.trim() ||
      typeof input.user !== "string" || !input.user.trim()) {
    return error("INVALID_REQUEST", "Seule une demande de création textuelle est autorisée.", 400);
  }
  const message = ["STUDIO CRÉATIF — Création artistique et texte uniquement. Aucun outil, recherche, action, publication ou mission. Réponds directement, au format demandé. N'invente pas de sources.",
    "Consignes de création : " + input.system.trim(), "Demande du projet : " + input.user.trim()].join("\n\n");
  if (message.length > 6000) return error("INVALID_REQUEST", "Demande de création trop longue (6000 caractères maximum).", 400);
  try {
    const result = await deps.complete(auth.userId, message);
    if (result.billingPolicy !== "free-only" || !((result.provider === "openrouter" && result.model === "openrouter/free") || (result.provider === "cloudflare" && result.model === "@cf/meta/llama-3.3-70b-instruct-fp8-fast")) ||
        typeof result.text !== "string" || !result.text.trim()) {
      return error("FREE_POLICY_NOT_CONFIRMED", "Réponse gratuite non confirmée. Aucun autre fournisseur lancé.", 502);
    }
    return json({ status: "success", text: result.text.trim(), metadata: {
      provider: result.provider, model: result.model, billingPolicy: result.billingPolicy
    }});
  } catch (e) {
    const status = (e as { status?: number } | null)?.status;
    const detail = (e as { detail?: string } | null)?.detail;
    if (typeof detail === "string" && /^Studio 0 € : OpenRouter [A-Z0-9_]{1,60} ; Cloudflare [A-Z0-9_]{1,60}\. Aucun secours facturable\.$/.test(detail)) return error(status === 429 ? "FREE_QUOTA" : "FREE_UNAVAILABLE", detail, status === 429 ? 429 : 503);
    if (status === 429) return error("FREE_QUOTA", "Quota du fournisseur gratuit atteint. Réessaie plus tard.", 429);
    return error("FREE_UNAVAILABLE", "Connexion AI Hub ou route Studio gratuite indisponible. Aucun secours facturable.", 503);
  }
}
