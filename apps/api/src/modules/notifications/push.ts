import { Expo, type ExpoPushMessage } from "expo-server-sdk";

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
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
