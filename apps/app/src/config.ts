import { mapStyleUrl, storeTilesUrl } from "./lib/mapStyle";

// VITE_* variables are inlined by Vite at build time.
const env = import.meta.env;
// Empty = the origin the app is served from: nginx (image) and the Vite dev server proxy /v1 and
// /tiles to the API, so the session cookie is first-party and no API host is baked in.
const API_URL = (env.VITE_API_BASE_URL || globalThis.location?.origin || "http://localhost:3000").replace(
  /\/+$/,
  "",
);
const TILES_URL = env.VITE_TILES_URL || API_URL;
const MAP_STYLE_URL = env.VITE_MAP_STYLE_URL || "https://tiles.openfreemap.org/styles/liberty";
const MAP_STYLE_URL_DARK = env.VITE_MAP_STYLE_URL_DARK || undefined;

export type SessionMode = "cookie" | "bearer";

// "1": sample stores around Łódź; "osm": every return machine from the OpenStreetMap snapshot.
const DEMO_SOURCE = env.VITE_DEMO === "osm" ? "osm" : env.VITE_DEMO === "1" ? "sample" : null;
const DEMO = DEMO_SOURCE !== null;

export const config = {
  /** Demo mode (`VITE_DEMO=1`): an in-browser fake API with sample stores, no backend needed. */
  demo: DEMO,
  demoSource: DEMO_SOURCE,
  apiUrl: API_URL,
  storeTilesUrl: storeTilesUrl(TILES_URL),
  mapStyleUrl: (theme: "light" | "dark") => mapStyleUrl(theme, MAP_STYLE_URL, MAP_STYLE_URL_DARK),
  vapidPublicKey: env.VITE_VAPID_PUBLIC_KEY || undefined,
  turnstileSiteKey: env.VITE_TURNSTILE_SITE_KEY || undefined,
  zappkaAuthUrl: env.VITE_ZAPPKA_AUTH_URL || undefined,
  /** Google OAuth client id. Sign-in with Google is hidden while it is unset. */
  googleClientId: env.VITE_GOOGLE_CLIENT_ID || undefined,
  /** Session transport (design P5): httpOnly cookie + CSRF by default, bearer token as fallback. */
  // The demo API has no cookies; bearer mode also makes the store screen poll instead of using SSE.
  sessionMode: (DEMO || env.VITE_SESSION_MODE === "bearer" ? "bearer" : "cookie") as SessionMode,
  /** Map polling cadence for the CDN status feed (design D10: 30–60 s). */
  statusFeedPollMs: 45_000,
  /** Fallback map centre (Łódź, ul. Piotrkowska) when location is unavailable. */
  defaultCenter: DEMO_SOURCE === "osm" ? { lat: 52.07, lng: 19.48 } : { lat: 51.7592, lng: 19.456 },
  /** Start zoom: the whole of Poland when showing every OSM machine. */
  initialZoom: DEMO_SOURCE === "osm" ? 6 : 14,
  helpEmail: "pomoc@bottlemap.pl",
  /** Website with the developer portal, linked from the home page; hidden when unknown. */
  webUrl: (env.VITE_WEB_URL || (env.DEV ? "http://localhost:5173" : "")).replace(/\/+$/, "") || undefined,
} as const;
