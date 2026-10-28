import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "bm.session.token";
const DEVICE_KEY = "bm.device.id";

let cachedToken: string | null | undefined;
let inflight: Promise<string> | null = null;

/** Random hex id; the device id only identifies the anonymous account and is not a secret. */
function randomId(): string {
  let out = "";
  for (let i = 0; i < 32; i++) out += Math.floor(Math.random() * 16).toString(16);
  return `${Date.now().toString(16)}-${out}`;
}

export async function getDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_KEY);
  if (existing) return existing;
  const id = randomId();
  await SecureStore.setItemAsync(DEVICE_KEY, id);
  return id;
}

export async function getStoredToken(): Promise<string | null> {
  if (cachedToken !== undefined) return cachedToken;
  cachedToken = await SecureStore.getItemAsync(TOKEN_KEY);
  return cachedToken;
}

export async function clearToken(): Promise<void> {
  cachedToken = null;
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

/**
 * Returns a session token, creating an anonymous device account via POST /v1/auth/device
 * on first launch (or after a 401). Concurrent callers share one bootstrap request.
 */
export async function ensureToken(bootstrap: (deviceId: string) => Promise<string>): Promise<string> {
  const token = await getStoredToken();
  if (token) return token;
  inflight ??= (async () => {
    try {
      const fresh = await bootstrap(await getDeviceId());
      await SecureStore.setItemAsync(TOKEN_KEY, fresh);
      cachedToken = fresh;
      return fresh;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
