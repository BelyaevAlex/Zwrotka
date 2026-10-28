/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the BottleMap API used by the developer portal (local `vite dev` only). */
  readonly VITE_API_BASE_URL?: string;
  /** URL of the Zwrotka PWA linked from the landing page (local `vite dev` only). */
  readonly VITE_APP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface BottleMapRuntimeConfig {
  /** Base URL of the API; empty means "same origin as this page". */
  apiBaseUrl?: string;
  /** URL of the Zwrotka PWA; empty falls back to the dev server or "/". */
  appUrl?: string;
}

interface Window {
  /** Served from /runtime-config.js, written by the container at start-up. */
  __BOTTLEMAP_CONFIG__?: BottleMapRuntimeConfig;
}
