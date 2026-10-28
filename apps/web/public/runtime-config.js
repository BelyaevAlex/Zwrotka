// Placeholder for local `vite dev`/`vite preview`; the container overwrites it at start-up
// from its API_BASE_URL and APP_URL env vars (infra/docker/web-runtime-config.sh).
// An empty apiBaseUrl means "same origin as this page"; an empty appUrl falls back in code.
/* global window */
window.__BOTTLEMAP_CONFIG__ = { apiBaseUrl: "", appUrl: "" };
