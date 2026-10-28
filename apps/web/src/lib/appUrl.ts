/**
 * Where "Pobierz Zwrotkę" sends people: the installable PWA (apps/app).
 *
 * Resolved when the page loads, like the API base URL (see ./api.ts): the container writes
 * /runtime-config.js from its APP_URL env var. Local `vite dev` falls back to the app's dev
 * server port.
 */
function resolveAppUrl(): string {
  const candidates = [
    typeof window === "undefined" ? undefined : window.__BOTTLEMAP_CONFIG__?.appUrl,
    import.meta.env.VITE_APP_URL,
  ];
  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (value) return value.replace(/\/+$/, "");
  }
  return import.meta.env.DEV ? "http://localhost:5174" : "/";
}

export const APP_URL = resolveAppUrl();
