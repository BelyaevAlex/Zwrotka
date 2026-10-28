import type { LatLng } from "@bottlemap/contracts";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { clearCoarseLocation, shareCoarseLocation } from "../api/queries";
import { createLocationReporter, type SentLocation } from "./throttle";

export type LocationPermission = "unknown" | "prompt" | "granted" | "denied" | "unsupported";

export interface Fix {
  location: LatLng;
  accuracyM: number;
  at: number;
}

export interface LocationContextValue {
  fix: Fix | null;
  permission: LocationPermission;
  /** Asks for a fresh, high-accuracy fix. Call only from a user action (spec "Foreground location"). */
  request: () => Promise<Fix | null>;
  /** "Lokalizacja" setting: share the coarse location for nearby alerts while the app is open. */
  sharing: boolean;
  setSharing: (on: boolean) => Promise<void>;
}

const LocationContext = createContext<LocationContextValue | null>(null);

const SHARING_KEY = "bm.pref.shareLocation";
const LAST_SENT_KEY = "bm.location.lastSent";

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable
  }
}

function toFix(p: GeolocationPosition): Fix {
  return {
    location: { lat: p.coords.latitude, lng: p.coords.longitude },
    accuracyM: p.coords.accuracy,
    at: p.timestamp || Date.now(),
  };
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const supported = typeof navigator !== "undefined" && !!navigator.geolocation;
  const [fix, setFix] = useState<Fix | null>(null);
  const [permission, setPermission] = useState<LocationPermission>(supported ? "unknown" : "unsupported");
  const [sharing, setSharingState] = useState<boolean>(() => readJson<boolean>(SHARING_KEY) ?? true);
  const sharingRef = useRef(sharing);
  sharingRef.current = sharing;
  const watchId = useRef<number | null>(null);

  const reporter = useMemo(
    () =>
      createLocationReporter({
        send: shareCoarseLocation,
        load: () => readJson<SentLocation>(LAST_SENT_KEY),
        save: (s) => writeJson(LAST_SENT_KEY, s),
      }),
    [],
  );

  const onFix = useCallback(
    (f: Fix) => {
      setFix(f);
      setPermission("granted");
      if (sharingRef.current && document.visibilityState !== "hidden") void reporter.offer(f.location);
    },
    [reporter],
  );

  const startWatch = useCallback(() => {
    if (!supported || watchId.current !== null) return;
    watchId.current = navigator.geolocation.watchPosition(
      (p) => onFix(toFix(p)),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) setPermission("denied");
      },
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 30_000 },
    );
  }, [supported, onFix]);

  // Only resume watching when permission was already granted earlier: no prompt without a user action.
  useEffect(() => {
    if (!supported) return;
    let status: PermissionStatus | undefined;
    const sync = () => {
      if (!status) return;
      setPermission(status.state as LocationPermission);
      if (status.state === "granted") startWatch();
    };
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((s) => {
        status = s;
        sync();
        s.addEventListener?.("change", sync);
      })
      .catch(() => setPermission("prompt"));
    return () => {
      status?.removeEventListener?.("change", sync);
      if (watchId.current !== null) navigator.geolocation?.clearWatch(watchId.current);
      watchId.current = null;
    };
  }, [supported, startWatch]);

  const request = useCallback(
    () =>
      new Promise<Fix | null>((resolve) => {
        if (!supported) {
          resolve(null);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (p) => {
            const f = toFix(p);
            onFix(f);
            startWatch();
            resolve(f);
          },
          (err) => {
            if (err.code === err.PERMISSION_DENIED) setPermission("denied");
            resolve(null);
          },
          { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
        );
      }),
    [supported, onFix, startWatch],
  );

  const setSharing = useCallback(
    async (on: boolean) => {
      setSharingState(on);
      writeJson(SHARING_KEY, on);
      if (!on) {
        reporter.forget();
        await clearCoarseLocation().catch(() => undefined);
      } else if (fix) {
        await reporter.offer(fix.location);
      }
    },
    [reporter, fix],
  );

  const value = useMemo(
    () => ({ fix, permission, request, sharing, setSharing }),
    [fix, permission, request, sharing, setSharing],
  );
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationContextValue {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error("useLocation must be used inside <LocationProvider>");
  return ctx;
}
