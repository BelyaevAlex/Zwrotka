import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { registerPushToken } from "./api/queries";
import { config } from "./config";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

let registered = false;

/**
 * Asks for notification permission, obtains the Expo push token and registers it with
 * POST /v1/me/push-tokens. Returns false when permission is denied or on a simulator.
 */
export async function ensurePushRegistration(): Promise<boolean> {
  if (registered) return true;
  if (!Device.isDevice || (Platform.OS !== "ios" && Platform.OS !== "android")) return false;

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Powiadomienia BottleMap",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return false;

  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  const projectId = config.easProjectId ?? extra?.eas?.projectId;
  const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  await registerPushToken(token, Platform.OS);
  registered = true;
  return true;
}
