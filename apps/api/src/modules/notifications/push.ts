import { Expo, type ExpoPushMessage } from "expo-server-sdk";
import webpush from "web-push";

export type PushPlatform = "ios" | "android" | "web";

/** `PushSubscription.toJSON()` sent by the web app (design P6). */
export interface WebPushSubscription {
  endpoint: string;
  expirationTime?: number | null;
  keys: { p256dh: string; auth: string };
}

export interface PushMessage {
  /** Expo push token, or the subscription endpoint URL for web. */
  to: string;
  title: string;
  body: string;
  /** In-app path opened when the notification is tapped, e.g. `/store/<storeId>`. */
  url?: string;
  data?: Record<string, unknown>;
  /** Defaults to an Expo (native) token when omitted. */
  platform?: PushPlatform;
  /** Required for `platform: "web"`. */
  subscription?: WebPushSubscription | null;
}

export interface PushSender {
  /** Sends messages; returns tokens the push service reports as no longer registered. */
  send(messages: PushMessage[]): Promise<{ invalidTokens: string[] }>;
}

/** Expo push service sender (design: mobile app uses Expo notifications). */
export function createExpoSender(options: { accessToken?: string } = {}): PushSender {
  const expo = new Expo(options.accessToken ? { accessToken: options.accessToken } : {});
  return {
    async send(messages) {
      const invalidTokens: string[] = [];
      const valid: ExpoPushMessage[] = [];
      for (const m of messages) {
        if (Expo.isExpoPushToken(m.to))
          valid.push({ to: m.to, title: m.title, body: m.body, data: m.data, sound: "default" });
      }
      for (const chunk of expo.chunkPushNotifications(valid)) {
        const tickets = await expo.sendPushNotificationsAsync(chunk);
        tickets.forEach((t, i) => {
          if (t.status === "error" && t.details?.error === "DeviceNotRegistered") {
            invalidTokens.push(String(chunk[i]!.to));
          }
        });
      }
      return { invalidTokens };
    },
  };
}

/** Subset of `web-push`'s `sendNotification`, injectable for tests. */
export type WebPushSend = (
  subscription: WebPushSubscription,
  payload: string,
  options: { vapidDetails: { subject: string; publicKey: string; privateKey: string }; TTL: number },
) => Promise<unknown>;

export interface WebPushOptions {
  vapid: { subject: string; publicKey?: string; privateKey?: string };
  send?: WebPushSend;
  log?: { warn: (obj: object, msg: string) => void };
}

/** Status codes meaning the subscription is gone and must not be used again. */
const GONE = new Set([404, 410]);
/** Keep undelivered notifications for a day at most; the status may have changed by then. */
const WEB_PUSH_TTL_S = 24 * 3600;

/** Web Push payload read by the app's service worker: `{ title, body, url }`. */
export const webPushPayload = (m: PushMessage): string =>
  JSON.stringify({ title: m.title, body: m.body, url: m.url ?? "/" });

/** Web Push sender with VAPID (design P6). Without VAPID keys, messages are skipped with a warning. */
export function createWebPushSender(options: WebPushOptions): PushSender {
  const send: WebPushSend = options.send ?? ((sub, payload, o) => webpush.sendNotification(sub, payload, o));
  const { subject, publicKey, privateKey } = options.vapid;
  return {
    async send(messages) {
      if (messages.length === 0) return { invalidTokens: [] };
      if (!publicKey || !privateKey) {
        options.log?.warn({ count: messages.length }, "web push skipped: VAPID keys not configured");
        return { invalidTokens: [] };
      }
      const vapidDetails = { subject, publicKey, privateKey };
      const results = await Promise.allSettled(
        messages.map(async (m) => {
          if (!m.subscription) return m.to; // unusable without keys: drop the record
          try {
            await send(m.subscription, webPushPayload(m), { vapidDetails, TTL: WEB_PUSH_TTL_S });
            return null;
          } catch (err) {
            const status = (err as { statusCode?: number }).statusCode;
            if (status !== undefined && GONE.has(status)) return m.to;
            options.log?.warn({ err, status }, "web push failed");
            return null;
          }
        }),
      );
      return {
        invalidTokens: results.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : [])),
      };
    },
  };
}

/** Routes each message to the sender for its platform: web → Web Push, ios/android → Expo. */
export function createPlatformSender(senders: { native: PushSender; web: PushSender }): PushSender {
  return {
    async send(messages) {
      const web = messages.filter((m) => m.platform === "web");
      const native = messages.filter((m) => m.platform !== "web");
      const results = await Promise.all([
        native.length > 0 ? senders.native.send(native) : { invalidTokens: [] },
        web.length > 0 ? senders.web.send(web) : { invalidTokens: [] },
      ]);
      return { invalidTokens: results.flatMap((r) => r.invalidTokens) };
    },
  };
}
