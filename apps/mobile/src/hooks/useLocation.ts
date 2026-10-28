import type { LatLng } from "@bottlemap/contracts";
import * as Location from "expo-location";
import { useCallback, useEffect, useState } from "react";

export type LocationPermission = "granted" | "denied" | "undetermined";

export interface DeviceLocation {
  location: LatLng | null;
  accuracyM: number | null;
  permission: LocationPermission;
  refresh: () => Promise<void>;
}

/** Foreground location for the map / nearest list. Never blocks the UI when permission is denied. */
export function useDeviceLocation(): DeviceLocation {
  const [location, setLocation] = useState<LatLng | null>(null);
  const [accuracyM, setAccuracy] = useState<number | null>(null);
  const [permission, setPermission] = useState<LocationPermission>("undetermined");

  const refresh = useCallback(async () => {
    const perm = await Location.requestForegroundPermissionsAsync();
    setPermission(perm.status as LocationPermission);
    if (perm.status !== "granted") return;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
    if (last) {
      setLocation({ lat: last.coords.latitude, lng: last.coords.longitude });
      setAccuracy(last.coords.accuracy ?? null);
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    setAccuracy(pos.coords.accuracy ?? null);
  }, []);

  useEffect(() => {
    refresh().catch(() => setPermission("denied"));
  }, [refresh]);

  return { location, accuracyM, permission, refresh };
}

export interface CapturedFix {
  location: LatLng;
  accuracyM: number;
}

/** High-accuracy fix for a status report (the API checks distance ≤ 75 m and accuracy ≤ 50 m). */
export async function captureReportLocation(): Promise<CapturedFix | null> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== "granted") return null;
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
  return {
    location: { lat: pos.coords.latitude, lng: pos.coords.longitude },
    // Platforms may omit accuracy; report a pessimistic value rather than pretending precision.
    accuracyM: Math.round(pos.coords.accuracy ?? 9999),
  };
}

/** "Podczas używania" / "Zawsze" / "Wyłączona" for the settings row. */
export async function locationPermissionLabel(): Promise<string> {
  const fg = await Location.getForegroundPermissionsAsync();
  if (fg.status !== "granted") return "Wyłączona";
  const bg = await Location.getBackgroundPermissionsAsync().catch(() => null);
  return bg?.status === "granted" ? "Zawsze" : "Podczas używania";
}
