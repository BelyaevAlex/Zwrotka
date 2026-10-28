import type { WebPushRegistration } from "../api/queries";

/**
 * Web Push subscription flow (design P6). iOS delivers Web Push only to an installed PWA
 * (16.4+), so in an iOS browser tab we show the "Dodaj do ekranu początkowego" guide instead
 * of asking for notification permission.
 */

export type PushAvailability = "supported" | "ios-install-required" | "unsupported" | "not-configured";

export interface PushEnv {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  vapidKey: string | undefined;
}

export function isIos(userAgent: string, platform = "", maxTouchPoints = 0): boolean {
  if (/iPad|iPhone|iPod/.test(userAgent)) return true;
  // iPadOS 13+ reports itself as a Mac; touch support gives it away.
  return platform === "MacIntel" && maxTouchPoints > 1;
}

/** True when running as an installed app (home screen), not in a browser tab. */
export function isStandalone(win: Window = window): boolean {
  const nav = win.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  return typeof win.matchMedia === "function" && win.matchMedia("(display-mode: standalone)").matches;
}

export function pushAvailability(env: PushEnv): PushAvailability {
  const ios = isIos(env.userAgent, env.platform, env.maxTouchPoints);
  if (ios && !env.standalone) return "ios-install-required";
  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) return "unsupported";
  if (!env.vapidKey) return "not-configured";
  return "supported";
}

export function currentPushEnv(vapidKey: string | undefined): PushEnv {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone: isStandalone(),
    hasServiceWorker: "serviceWorker" in navigator,
    hasPushManager: typeof window !== "undefined" && "PushManager" in window,
    hasNotification: typeof Notification !== "undefined",
    vapidKey,
  };
}

/** VAPID public key (base64url) → bytes for `applicationServerKey`. */
export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Builds the `POST /v1/me/push-tokens` body for a subscription. */
export function webPushRegistration(sub: PushSubscription): WebPushRegistration {
  return { platform: "web", token: sub.endpoint, subscription: sub.toJSON() };
}

/** Reuses the existing subscription or creates one, then registers it with the API. */
export async function subscribeToPush(opts: {
  registration: Pick<ServiceWorkerRegistration, "pushManager">;
  vapidKey: string;
  register: (body: WebPushRegistration) => Promise<void>;
}): Promise<PushSubscription> {
  const pm = opts.registration.pushManager;
  const sub =
    (await pm.getSubscription()) ??
    (await pm.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(opts.vapidKey) as BufferSource,
    }));
  await opts.register(webPushRegistration(sub));
  return sub;
}

export type EnablePushResult = "ok" | PushAvailability | "denied";

/**
 * Called from a user gesture (turning on a notification switch). Never prompts for permission
 * on iOS outside the installed app.
 */
export async function enablePush(deps: {
  env: PushEnv;
  requestPermission: () => Promise<NotificationPermission>;
  getRegistration: () => Promise<Pick<ServiceWorkerRegistration, "pushManager">>;
  register: (body: WebPushRegistration) => Promise<void>;
}): Promise<EnablePushResult> {
  const availability = pushAvailability(deps.env);
  if (availability !== "supported") return availability;
  const permission = await deps.requestPermission();
  if (permission !== "granted") return "denied";
  await subscribeToPush({
    registration: await deps.getRegistration(),
    vapidKey: deps.env.vapidKey!,
    register: deps.register,
  });
  return "ok";
}
