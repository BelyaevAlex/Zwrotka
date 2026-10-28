import { config } from "../config";
import { createSession, indexedDbTokenStore, memoryTokenStore } from "./session";

function localStorageOrUndefined(): Storage | undefined {
  try {
    return typeof localStorage !== "undefined" && typeof localStorage.getItem === "function"
      ? localStorage
      : undefined;
  } catch {
    return undefined;
  }
}

/** The app-wide session (cookie by default, IndexedDB bearer fallback). */
export const session = createSession({
  mode: config.sessionMode,
  apiUrl: config.apiUrl,
  fetch: (req) => fetch(req),
  cookies: () => (typeof document === "undefined" ? "" : document.cookie),
  storage: localStorageOrUndefined(),
  // Demo/OSM: the in-browser API accepts any token, so nothing needs to survive a reload
  // (and IndexedDB, which can hang in WebKit, stays out of the way).
  tokens: config.sessionMode === "bearer" && !config.demo ? indexedDbTokenStore() : memoryTokenStore(),
});
