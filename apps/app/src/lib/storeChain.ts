import type { StoreSummary } from "@bottlemap/contracts";
import { chainName } from "./chains";

type WithChain = Pick<StoreSummary, "chain"> & { chainKey?: string | null };

/** Normalised chain id from the API (`chainKey`), when present. */
export function chainKeyOf(store: WithChain): string | null {
  return store.chainKey ?? null;
}

/** Props for `<BrandMark {...markProps(store)} />` (chain + its normalised key). */
export function markProps(store: WithChain): { chain: string | null; chainKey: string | null } {
  return { chain: store.chain ?? null, chainKey: chainKeyOf(store) };
}

/** Normalised chain label ("Lidl" for "Lidl sp. z o.o"), or null for machines without a chain. */
export function chainLabel(store: WithChain): string | null {
  return store.chain?.trim() ? chainName(store) : null;
}
