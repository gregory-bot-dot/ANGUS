const EXPLICIT_SEARCH_PATTERNS = [
  /\bcherche(?:r)?\s+(?:sur\s+)?internet\b/i,
  /\brecherche(?:r)?\s+(?:sur\s+)?internet\b/i,
  /\bfais(?:-moi)?\s+une\s+recherche\b/i,
  /\bva(?:s)?\s+sur\s+internet\b/i,
  /\bsur\s+le\s+web\b/i,
  /\bcherche\s+des\s+sources\b/i,
  /\bvérifie\s+sur\s+internet\b/i,
];

const FRESH_INFORMATION_PATTERNS = [
  /\baujourd'hui\b/i,
  /\bactuellement\b/i,
  /\ben ce moment\b/i,
  /\bderni(?:ère|ères|er|ers)\s+(?:actualité|actualités|nouvelle|nouvelles|version|mise à jour)\b/i,
  /\bcette semaine\b/i,
  /\bce mois-ci\b/i,
  /\brécemment\b/i,
  /\bprix actuel\b/i,
  /\btaux actuel\b/i,
  /\bdernières informations\b/i,
  /\bà jour\b/i,
];

export function shouldSearchWeb(message: string): boolean {
  const normalizedMessage = message.trim();

  if (!normalizedMessage) {
    return false;
  }

  return [
    ...EXPLICIT_SEARCH_PATTERNS,
    ...FRESH_INFORMATION_PATTERNS,
  ].some((pattern) => pattern.test(normalizedMessage));
}