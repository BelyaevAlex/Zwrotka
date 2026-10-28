import { mapStyleUrl, storeTilesUrl } from "./lib/mapStyle";

// EXPO_PUBLIC_* variables are inlined by the Expo bundler at build time.
const API_URL = (process.env.EXPO_PUBLIC_API_URL || "http://localhost:3000").replace(/\/+$/, "");
const TILES_URL = process.env.EXPO_PUBLIC_TILES_URL || API_URL;
const MAP_STYLE_URL = process.env.EXPO_PUBLIC_MAP_STYLE_URL || "https://demotiles.maplibre.org/style.json";
const MAP_STYLE_URL_DARK = process.env.EXPO_PUBLIC_MAP_STYLE_URL_DARK || undefined;

export const config = {
  apiUrl: API_URL,
  storeTilesUrl: storeTilesUrl(TILES_URL),
  mapStyleUrl: (theme: "light" | "dark") => mapStyleUrl(theme, MAP_STYLE_URL, MAP_STYLE_URL_DARK),
  easProjectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || undefined,
  zappkaAuthUrl: process.env.EXPO_PUBLIC_ZAPPKA_AUTH_URL || undefined,
  /** Map polling cadence for the CDN status feed (design D10: 30–60 s). */
  statusFeedPollMs: 45_000,
  /** Fallback map centre (Łódź, ul. Piotrkowska) when location is unavailable. */
  defaultCenter: { lat: 51.7592, lng: 19.456 },
  helpEmail: "pomoc@bottlemap.pl",
} as const;
