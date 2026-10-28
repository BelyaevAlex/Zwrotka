import type { LatLng } from "@bottlemap/contracts";
import { distanceM } from "@bottlemap/domain";

/** Foreground location sharing limits (design P7, spec pwa-client "Foreground location"). */
export const LOCATION_MIN_INTERVAL_MS = 10 * 60_000;
export const LOCATION_MIN_DISTANCE_M = 200;

export interface SentLocation {
  location: LatLng;
  at: number;
}

/** Send at most every 10 minutes and only after moving more than 200 m from the last sent fix. */
export function shouldSendLocation(last: SentLocation | null, next: LatLng, now: number): boolean {
  if (!last) return true;
  if (now - last.at < LOCATION_MIN_INTERVAL_MS) return false;
  return distanceM(last.location, next) > LOCATION_MIN_DISTANCE_M;
}

/** Serialises calls and applies `shouldSendLocation`; remembers the last successful send. */
export function createLocationReporter(deps: {
  send: (p: LatLng) => Promise<void>;
  now?: () => number;
  load?: () => SentLocation | null;
  save?: (s: SentLocation | null) => void;
}) {
  let last: SentLocation | null = deps.load?.() ?? null;
  let busy = false;
  const now = deps.now ?? Date.now;
  return {
    async offer(p: LatLng): Promise<boolean> {
      if (busy || !shouldSendLocation(last, p, now())) return false;
      busy = true;
      try {
        await deps.send(p);
        last = { location: p, at: now() };
        deps.save?.(last);
        return true;
      } catch {
        return false;
      } finally {
        busy = false;
      }
    },
    forget() {
      last = null;
      deps.save?.(null);
    },
    get last() {
      return last;
    },
  };
}
