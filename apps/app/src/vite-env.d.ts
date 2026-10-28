/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_TILES_URL?: string;
  readonly VITE_MAP_STYLE_URL?: string;
  readonly VITE_MAP_STYLE_URL_DARK?: string;
  readonly VITE_VAPID_PUBLIC_KEY?: string;
  readonly VITE_TURNSTILE_SITE_KEY?: string;
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  readonly VITE_ZAPPKA_AUTH_URL?: string;
  /** "cookie" (default, httpOnly session + CSRF) or "bearer" (token in IndexedDB; local dev across sites). */
  readonly VITE_SESSION_MODE?: string;
  /** "1": in-browser demo API with sample stores; "osm": with the OpenStreetMap snapshot (src/demo). */
  readonly VITE_DEMO?: string;
  /** Website (apps/web) whose developer portal the home page links to; dev defaults to :5173. */
  readonly VITE_WEB_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
