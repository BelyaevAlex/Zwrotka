/**
 * Resolves the basemap style URL for a theme. `EXPO_PUBLIC_MAP_STYLE_URL` may contain a
 * `{theme}` placeholder (…/styles/{theme}.json); otherwise an explicit dark URL can be set
 * with `EXPO_PUBLIC_MAP_STYLE_URL_DARK`.
 */
export function mapStyleUrl(theme: "light" | "dark", url: string, darkUrl?: string): string {
  if (url.includes("{theme}")) return url.replaceAll("{theme}", theme);
  if (theme === "dark" && darkUrl) return darkUrl;
  return url;
}

/** `/tiles/stores/{z}/{x}/{y}.mvt` on the API/CDN origin. */
export function storeTilesUrl(base: string): string {
  return `${base.replace(/\/+$/, "")}/tiles/stores/{z}/{x}/{y}.mvt`;
}
