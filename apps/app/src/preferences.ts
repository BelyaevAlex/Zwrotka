import { useCallback, useState } from "react";
import { config } from "./config";
import { FILTERS, type FilterKey } from "./lib/filters";

const DEFAULT_FILTER_KEY = "bm.pref.defaultFilter";

function isFilterKey(v: string | null): v is FilterKey {
  return FILTERS.some((f) => f.key === v);
}

/**
 * "Działa teraz" by default, as in the mockup — except with OSM data, where no machine has a live
 * status yet, so that filter would hide every point.
 */
const FALLBACK_FILTER: FilterKey | null = config.demoSource === "osm" ? null : "works_now";

export function readDefaultFilter(): FilterKey | null {
  try {
    const v = localStorage.getItem(DEFAULT_FILTER_KEY);
    if (v === null) return FALLBACK_FILTER;
    return isFilterKey(v) ? v : null;
  } catch {
    return FALLBACK_FILTER;
  }
}

/** Locally stored "Domyślny filtr" (applied when the map opens). `null` = no filter. */
export function useDefaultFilter(): [FilterKey | null, (f: FilterKey | null) => void] {
  const [value, setValue] = useState<FilterKey | null>(readDefaultFilter);
  const update = useCallback((f: FilterKey | null) => {
    setValue(f);
    try {
      localStorage.setItem(DEFAULT_FILTER_KEY, f ?? "none");
    } catch {
      // ignore
    }
  }, []);
  return [value, update];
}
