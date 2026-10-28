import { describe, expect, it, vi } from "vitest";
import {
  enablePush,
  isIos,
  pushAvailability,
  subscribeToPush,
  urlBase64ToUint8Array,
  type PushEnv,
} from "./push";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36";

const env = (over: Partial<PushEnv> = {}): PushEnv => ({
  userAgent: ANDROID,
  standalone: false,
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  vapidKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
  ...over,
});

function fakeSubscription(endpoint = "https://push.example/sub/1") {
  return {
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: "p", auth: "a" } }),
  } as unknown as PushSubscription;
}

describe("platform detection", () => {
  it("detects iOS including iPadOS desktop mode", () => {
    expect(isIos(IPHONE)).toBe(true);
    expect(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 5)).toBe(true);
    expect(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 0)).toBe(false);
    expect(isIos(ANDROID)).toBe(false);
  });

  it("requires installation on iOS outside standalone mode", () => {
    expect(pushAvailability(env({ userAgent: IPHONE, standalone: false }))).toBe("ios-install-required");
    expect(pushAvailability(env({ userAgent: IPHONE, standalone: true }))).toBe("supported");
    expect(pushAvailability(env({ hasPushManager: false }))).toBe("unsupported");
    expect(pushAvailability(env({ vapidKey: undefined }))).toBe("not-configured");
  });
});

describe("urlBase64ToUint8Array", () => {
  it("decodes base64url without padding", () => {
    expect(Array.from(urlBase64ToUint8Array("AQID_w"))).toEqual([1, 2, 3, 255]);
    expect(urlBase64ToUint8Array(env().vapidKey!)).toHaveLength(65);
  });
});

describe("subscribeToPush", () => {
  it("subscribes with the VAPID key and registers {platform: web, token: endpoint, subscription}", async () => {
    const sub = fakeSubscription();
    const pushManager = { getSubscription: vi.fn(async () => null), subscribe: vi.fn(async () => sub) };
    const register = vi.fn(async () => undefined);
    await subscribeToPush({ registration: { pushManager } as never, vapidKey: env().vapidKey!, register });
    expect(pushManager.subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ userVisibleOnly: true, applicationServerKey: expect.any(Uint8Array) }),
    );
    expect(register).toHaveBeenCalledWith({
      platform: "web",
      token: "https://push.example/sub/1",
      subscription: { endpoint: "https://push.example/sub/1", keys: { p256dh: "p", auth: "a" } },
    });
  });

  it("reuses an existing subscription", async () => {
    const pushManager = {
      getSubscription: vi.fn(async () => fakeSubscription("https://e/2")),
      subscribe: vi.fn(),
    };
    const register = vi.fn(async () => undefined);
    await subscribeToPush({ registration: { pushManager } as never, vapidKey: "AQID", register });
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ token: "https://e/2" }));
  });
});

describe("enablePush", () => {
  it("never asks for permission in an iOS browser tab", async () => {
    const requestPermission = vi.fn(async () => "granted" as const);
    const result = await enablePush({
      env: env({ userAgent: IPHONE }),
      requestPermission,
      getRegistration: vi.fn(),
      register: vi.fn(),
    });
    expect(result).toBe("ios-install-required");
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("returns denied when the user blocks notifications", async () => {
    const register = vi.fn();
    const result = await enablePush({
      env: env(),
      requestPermission: async () => "denied",
      getRegistration: vi.fn(),
      register,
    });
    expect(result).toBe("denied");
    expect(register).not.toHaveBeenCalled();
  });

  it("subscribes and registers after permission is granted", async () => {
    const register = vi.fn(async () => undefined);
    const pushManager = { getSubscription: async () => null, subscribe: async () => fakeSubscription() };
    const result = await enablePush({
      env: env(),
      requestPermission: async () => "granted",
      getRegistration: async () => ({ pushManager }) as never,
      register,
    });
    expect(result).toBe("ok");
    expect(register).toHaveBeenCalledTimes(1);
  });
});
