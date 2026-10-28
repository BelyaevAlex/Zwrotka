import type { LatLng } from "@bottlemap/contracts";
import { webDirectionsUrl } from "../lib/navigation";
import { isIos } from "../pwa/push";

/** Walking-directions link for this device (Apple Maps on iOS, Google Maps elsewhere). */
export function directionsHref(to: LatLng): string {
  const ios =
    typeof navigator !== "undefined" &&
    isIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
  return webDirectionsUrl(to, ios);
}
