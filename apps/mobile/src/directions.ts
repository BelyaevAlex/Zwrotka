import type { LatLng } from "@bottlemap/contracts";
import * as Linking from "expo-linking";
import { Alert, Platform } from "react-native";
import { directionsUrls } from "./lib/navigation";

/** Opens walking directions in the platform maps app ("Prowadź do automatu"). */
export async function openWalkingDirections(to: LatLng, label?: string): Promise<void> {
  for (const url of directionsUrls(Platform.OS, to, label)) {
    try {
      if (url.startsWith("https://") || (await Linking.canOpenURL(url))) {
        await Linking.openURL(url);
        return;
      }
    } catch {
      // try the next candidate
    }
  }
  Alert.alert("Nie można otworzyć map", "Zainstaluj aplikację z mapami, aby wyznaczyć trasę.");
}
