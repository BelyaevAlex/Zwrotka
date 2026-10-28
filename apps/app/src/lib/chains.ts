import type { StoreSummary } from "@bottlemap/contracts";
import { chainKey } from "@bottlemap/domain";

/**
 * How a chain is shown (change store-chain-branding): its name in our own type on a tile in an
 * approximate brand colour. No third-party logo artwork is used.
 */
export interface ChainMarkStyle {
  /** Full name for screen readers and inline text. */
  label: string;
  /** Short text that fits a 44 px tile. */
  short: string;
  bg: string;
  fg: string;
  /** False for unknown chains (neutral tile) and for no chain at all (bottle icon). */
  known: boolean;
}

const KNOWN: Record<string, Omit<ChainMarkStyle, "known">> = {
  zabka: { label: "Żabka", short: "żabka", bg: "#0f8a3c", fg: "#ffffff" },
  biedronka: { label: "Biedronka", short: "Biedronka", bg: "#d7141a", fg: "#ffffff" },
  lidl: { label: "Lidl", short: "Lidl", bg: "#0050aa", fg: "#fff000" },
  dino: { label: "Dino", short: "Dino", bg: "#c8102e", fg: "#ffffff" },
  kaufland: { label: "Kaufland", short: "Kaufland", bg: "#e10915", fg: "#ffffff" },
  aldi: { label: "Aldi", short: "Aldi", bg: "#00205b", fg: "#ffffff" },
  auchan: { label: "Auchan", short: "Auchan", bg: "#e2001a", fg: "#ffffff" },
  netto: { label: "Netto", short: "Netto", bg: "#ffd200", fg: "#1d1d1b" },
  carrefour: { label: "Carrefour", short: "Carrefour", bg: "#004e9f", fg: "#ffffff" },
  stokrotka: { label: "Stokrotka", short: "Stokrotka", bg: "#00843d", fg: "#ffffff" },
  lewiatan: { label: "Lewiatan", short: "Lewiatan", bg: "#e30613", fg: "#ffffff" },
  "moj-recyklomat": { label: "Mój Recyklomat", short: "Recyklomat", bg: "#00a19a", fg: "#ffffff" },
};

/** Style for a store's chain; `key` from the API wins, otherwise it is derived from `chain`. */
export function chainMark(chain: string | null | undefined, key?: string | null): ChainMarkStyle {
  const k = key ?? chainKey(chain);
  if (k && KNOWN[k]) return { ...KNOWN[k], known: true };
  if (chain?.trim()) {
    const name = chain.trim();
    const short = name.length <= 10 ? name : `${name.split(/\s+/)[0]!.slice(0, 9)}…`;
    return { label: name, short, bg: "var(--bm-surface-2)", fg: "var(--bm-text)", known: false };
  }
  return {
    label: "Butelkomat",
    short: "Butelkomat",
    bg: "var(--bm-surface-2)",
    fg: "var(--bm-muted)",
    known: false,
  };
}

/** Whether a store has any chain at all (unknown → bottle icon). */
export const hasChain = (chain: string | null | undefined) => Boolean(chain?.trim());

/* ---- Zwrotka panels (Figma): chain filter list and letter tiles ---- */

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
export function chainName(store: Pick<StoreSummary, "chain"> & { chainKey?: string | null }): string {
  return chainMark(store.chain, store.chainKey).label;
}

/** Letter shown in the chain tile (no store logos): "L" for Lidl, "Ż" for Żabka. */
export function chainLetter(chain: string | null | undefined): string {
  const first = chain?.trim().charAt(0);
  return first ? first.toLocaleUpperCase("pl-PL") : "A";
}

/**
 * Background/text colours of a chain tile: the chain's colour for known chains, neutral otherwise
 * (change store-chain-branding). Applied inline so every letter/name tile shares one source.
 */
export function chainTileStyle(
  chain: string | null | undefined,
  key?: string | null,
): { background: string; color: string } {
  const m = chainMark(chain, key);
  return m.known
    ? { background: m.bg, color: m.fg }
    : { background: "var(--bm-surface2)", color: "var(--bm-text)" };
}
