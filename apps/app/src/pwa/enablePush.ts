import { registerWebPush } from "../api/queries";
import { config } from "../config";
import { currentPushEnv, enablePush, type EnablePushResult } from "./push";

/** Browser wiring for `enablePush` (kept separate so push.ts stays testable). */
export function enableBrowserPush(): Promise<EnablePushResult> {
  return enablePush({
    env: currentPushEnv(config.vapidPublicKey),
    requestPermission: () => Notification.requestPermission(),
    getRegistration: () => navigator.serviceWorker.ready,
    register: registerWebPush,
  });
}
