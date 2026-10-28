import type { StoreSummary } from "@bottlemap/contracts";

/** Chains offered in the "Sieci sklepów" filter, in the Figma order. */
export const CHAINS = [
  "Lidl",
  "Biedronka",
  "Kaufland",
  "Dino",
  "Netto",
  "Carrefour",
  "Stokrotka",
  "Żabka",
  "Auchan",
] as const;

/** Display name of a store's chain; machines without a known operator are just "Automat". */
export function chainName(store: Pick<StoreSummary, "chain">): string {
  return store.chain?.trim() || "Automat";
}

/** Letter shown in the chain tile (no store logos): "L" for Lidl, "Ż" for Żabka. */
export function chainLetter(chain: string | null | undefined): string {
  const first = chain?.trim().charAt(0);
  return first ? first.toLocaleUpperCase("pl-PL") : "A";
}
