import type { LatLng } from "@bottlemap/contracts";

/**
 * Walking-directions deep links for the platform maps app. iOS → Apple Maps,
 * Android → Google Maps navigation intent (falls back to the geo: URI).
 */
export function directionsUrls(platform: "ios" | "android" | string, to: LatLng, label?: string): string[] {
  const ll = `${to.lat},${to.lng}`;
  const q = label ? encodeURIComponent(label) : "";
  if (platform === "ios") {
    return [`maps://?daddr=${ll}&dirflg=w`, `https://maps.apple.com/?daddr=${ll}&dirflg=w`];
  }
  return [
    `google.navigation:q=${ll}&mode=w`,
    `geo:${ll}?q=${ll}${q ? `(${q})` : ""}`,
    `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=walking`,
  ];
}

/**
 * Navigation hand-off for the web app (design P4): Apple Maps via `maps://` on iOS, Google Maps
 * with walking directions everywhere else.
 */
export function webDirectionsUrl(to: LatLng, ios: boolean): string {
  const ll = `${to.lat},${to.lng}`;
  if (ios) return `maps://?daddr=${ll}&dirflg=w`;
  return `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=walking`;
}
