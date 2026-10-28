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
  tokens: config.sessionMode === "bearer" ? indexedDbTokenStore() : memoryTokenStore(),
});
