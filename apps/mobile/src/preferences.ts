import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useState } from "react";
import { FILTERS, type FilterKey } from "./lib/filters";

const DEFAULT_FILTER_KEY = "bm.pref.defaultFilter";

function isFilterKey(v: string | null): v is FilterKey {
  return FILTERS.some((f) => f.key === v);
}

/** Locally stored "Domyślny filtr" (applied when the map opens). `null` = no filter. */
export function useDefaultFilter(): [FilterKey | null, (f: FilterKey | null) => void, boolean] {
  const [value, setValue] = useState<FilterKey | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(DEFAULT_FILTER_KEY)
      .then((v) => setValue(v === null ? "works_now" : isFilterKey(v) ? v : null))
      .catch(() => setValue("works_now"))
      .finally(() => setLoaded(true));
  }, []);

  const update = useCallback((f: FilterKey | null) => {
    setValue(f);
    void SecureStore.setItemAsync(DEFAULT_FILTER_KEY, f ?? "none");
  }, []);

  return [value, update, loaded];
}
