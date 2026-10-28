/**
 * Store chains (change store-chain-branding). OSM and partner data spell brands inconsistently
 * ("Lidl", "Lidl sp. z o.o", "LIDL Polska"); `chainKey` turns them into one stable key.
 */

const ALIASES: Record<string, string> = {
  zabka: "zabka",
  "zabka polska": "zabka",
  "zabka nano": "zabka",
  biedronka: "biedronka",
  "jeronimo martins": "biedronka",
  lidl: "lidl",
  dino: "dino",
  kaufland: "kaufland",
  aldi: "aldi",
  auchan: "auchan",
  netto: "netto",
  carrefour: "carrefour",
  "carrefour express": "carrefour",
  stokrotka: "stokrotka",
  lewiatan: "lewiatan",
  "moj recyklomat": "moj-recyklomat",
  recyklomat: "moj-recyklomat",
};

const SUFFIXES = /\b(sp\.?\s*z\s*o\.?\s*o\.?|s\.?\s*a\.?|sp\.?\s*k\.?|polska|poland)\b/g;

const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/Ł/g, "l").toLowerCase();

/** Normalised chain key, e.g. "Lidl sp. z o.o" → "lidl"; null for empty input. */
export function chainKey(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const base = fold(raw)
    .replace(SUFFIXES, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!base) return null;
  if (ALIASES[base]) return ALIASES[base];
  // "Biedronka Codziennie Niskie Ceny" → first known word wins.
  for (const word of base.split(" ")) if (ALIASES[word]) return ALIASES[word];
  return base.replace(/ /g, "-");
}
