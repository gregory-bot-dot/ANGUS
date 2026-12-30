import type { RequestWorkMode } from "../../../packages/contracts/src/index.js";
import type { TavilySearchResult } from "./tavily-search.js";

export function parseWorkMode(value: unknown): RequestWorkMode | null {
  return value === undefined || value === "assistant" ? "assistant" :
    value === "flash" || value === "research" ? value : null;
}

export function workModeMessage(mode: RequestWorkMode, message: string): string {
  if (mode === "flash") return "Mode Flash : réponds directement et brièvement, sans action ni recherche externe. Si une information actuelle est indispensable, indique qu'elle doit être vérifiée en mode Recherche.\n\n" + message;
  if (mode === "research") return "Mode Recherche : synthétise uniquement les éléments documentaires fournis. Distingue faits et incertitudes ; cite les références par [Source n], sans inventer d'URL ni prétendre avoir vérifié ce qui ne l'est pas. Ne propose aucune action.\n\n" + message;
  return message;
}

/** Only show real URLs from the authorised search response, never model-generated links. */
export function usableResearchSources(results: TavilySearchResult[]): TavilySearchResult[] {
  const seen = new Set<string>();
  return results.filter(source => {
    try {
      const url = new URL(source.url);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
          !source.title.trim() || !source.content.trim() || seen.has(url.href)) return false;
      seen.add(url.href);
      return true;
    } catch { return false; }
  }).slice(0, 5);
}
