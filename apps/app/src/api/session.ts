import type { SessionMode } from "../config";

/**
 * Anonymous device session for the browser (design P5).
 *
 * - cookie mode (default): `POST /v1/auth/device` sets `bm_session` (httpOnly) and `bm_csrf`
 *   (readable). Every request goes out with `credentials: "include"`; mutating requests carry
 *   `X-CSRF-Token: <bm_csrf>` (double-submit).
 * - bearer mode (`VITE_SESSION_MODE=bearer`, e.g. local dev across sites): the token from the
 *   bootstrap response is kept in IndexedDB and sent as `Authorization: Bearer`.
 *
 * A random device id is persisted in localStorage. On 401 (or a CSRF rejection) the session is
 * re-bootstrapped once and the request retried.
 */

export const CSRF_COOKIE = "bm_csrf";
export const CSRF_HEADER = "X-CSRF-Token";
export const DEVICE_ID_KEY = "bm.deviceId";
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isMutating(method: string): boolean {
  return MUTATING.has(method.toUpperCase());
}

/** Reads one cookie value from a `document.cookie` string. */
export function readCookie(name: string, cookies: string): string | undefined {
  for (const part of cookies.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      const raw = part.slice(i + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return undefined;
}

/** Auth headers for one request. Bearer requests never need the CSRF token. */
export function authHeaders(opts: {
  mode: SessionMode;
  method: string;
  csrf?: string;
  token?: string;
}): Record<string, string> {
  if (opts.mode === "bearer") return opts.token ? { Authorization: `Bearer ${opts.token}` } : {};
  return isMutating(opts.method) && opts.csrf ? { [CSRF_HEADER]: opts.csrf } : {};
}

function randomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function getDeviceId(storage: Pick<Storage, "getItem" | "setItem"> | undefined): string {
  try {
    const existing = storage?.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const id = `web-${randomId()}`;
    storage?.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return `web-${randomId()}`;
  }
}

/**
 * Issues a new device id so the next `/v1/auth/device` creates a fresh anonymous user instead of
 * reopening the Google-linked account that was just signed out of.
 */
export function rotateDeviceId(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | undefined,
): string {
  try {
    storage?.removeItem(DEVICE_ID_KEY);
  } catch {
    // storage blocked
  }
  return getDeviceId(storage);
}

// ---- bearer token store (IndexedDB, memory fallback) ---------------------------------------

export interface TokenStore {
  get(): Promise<string | undefined>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
}

export function memoryTokenStore(): TokenStore {
  let token: string | undefined;
  return {
    get: async () => token,
    set: async (t) => {
      token = t;
    },
    clear: async () => {
      token = undefined;
    },
  };
}

const DB_NAME = "bottlemap";
const STORE = "session";
const KEY = "token";

function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Rejects if `p` has not settled within `ms` (change api-hang-resilience). */
export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

export const IDB_TIMEOUT_MS = 1_500;

/**
 * Token kept in IndexedDB (not localStorage) so it survives reloads and is not sync-readable.
 * IndexedDB can hang (WebKit) or be blocked; every operation is bounded by `timeoutMs`, and after
 * the first failure the token lives in memory for the rest of the page's life.
 */
export function indexedDbTokenStore(opts: { idb?: IDBFactory; timeoutMs?: number } = {}): TokenStore {
  const idb = opts.idb ?? (typeof indexedDB === "undefined" ? undefined : indexedDB);
  const timeoutMs = opts.timeoutMs ?? IDB_TIMEOUT_MS;
  const memory = memoryTokenStore();
  if (!idb) return memory;
  let failed = false;
  let dbp: Promise<IDBDatabase> | undefined;
  const db = () => {
    dbp ??= new Promise<IDBDatabase>((resolve, reject) => {
      const open = idb.open(DB_NAME, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
      open.onblocked = () => reject(new Error("IndexedDB open blocked"));
    });
    return dbp;
  };
  const tx = async (mode: IDBTransactionMode) => (await db()).transaction(STORE, mode).objectStore(STORE);
  /** Runs an IDB operation with a timeout; on any failure switches to memory for good. */
  const run = async <T>(op: () => Promise<T>, fallback: () => Promise<T>): Promise<T> => {
    if (failed) return fallback();
    try {
      return await withTimeout(op(), timeoutMs, "IndexedDB");
    } catch {
      failed = true;
      return fallback();
    }
  };
  return {
    get: () =>
      run(
        async () => ((await idbRequest((await tx("readonly")).get(KEY))) as string | undefined) ?? undefined,
        memory.get,
      ),
    set: (t) =>
      run(
        async () => {
          await idbRequest((await tx("readwrite")).put(t, KEY));
          await memory.set(t);
        },
        () => memory.set(t),
      ),
    clear: () =>
      run(async () => {
        await idbRequest((await tx("readwrite")).delete(KEY));
        await memory.clear();
      }, memory.clear),
  };
}

// ---- session ------------------------------------------------------------------------------

export interface SessionDeps {
  mode: SessionMode;
  apiUrl: string;
  fetch: (input: Request) => Promise<Response>;
  cookies: () => string;
  storage?: Pick<Storage, "getItem" | "setItem">;
  tokens: TokenStore;
  /** Every request (including the bootstrap) is aborted after this long; default 15 s. */
  requestTimeoutMs?: number;
}

export const REQUEST_TIMEOUT_MS = 15_000;

export interface Session {
  /** Makes sure a session exists (single-flight bootstrap). */
  ensure(): Promise<void>;
  /** Forgets the session so the next call bootstraps again. */
  reset(): Promise<void>;
  /**
   * Takes over a session issued by another endpoint, i.e. sign-in with Google. In cookie mode
   * the Set-Cookie header has already done the work; in bearer mode the new token has to replace
   * the anonymous one, or the next request would still be made as the previous user.
   */
  adopt(token: string): Promise<void>;
  /** Headers to attach to a request with the given method. */
  headers(method: string): Promise<Record<string, string>>;
  /** fetch() with credentials, auth headers and one re-bootstrap on 401 / CSRF rejection. */
  fetch(input: Request): Promise<Response>;
}

export function createSession(deps: SessionDeps): Session {
  const timeoutMs = deps.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
  let inflight: Promise<void> | null = null;
  let bootstrapped = false;
  let token: string | undefined;
  let tokenLoaded = false;

  const hasSession = async (): Promise<boolean> => {
    if (deps.mode === "bearer") {
      if (!tokenLoaded) {
        token = await deps.tokens.get().catch(() => undefined);
        tokenLoaded = true;
      }
      return !!token;
    }
    // bm_session is httpOnly; its readable twin bm_csrf tells us a session exists. When the API
    // lives on another site the cookie is not readable here, so also trust this page's bootstrap.
    return bootstrapped || !!readCookie(CSRF_COOKIE, deps.cookies());
  };

  const bootstrap = async () => {
    // Bounded like every request: a hanging bootstrap must not block the whole app.
    const res = await withTimeout(
      deps.fetch(
        new Request(`${deps.apiUrl}/v1/auth/device`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ deviceId: getDeviceId(deps.storage) }),
        }),
      ),
      timeoutMs,
      "Device bootstrap",
    );
    if (!res.ok) throw new Error(`Device bootstrap failed: HTTP ${res.status}`);
    const body = (await res.json()) as { token?: string };
    if (deps.mode === "bearer") {
      if (!body.token) throw new Error("Device bootstrap returned no token");
      token = body.token;
      tokenLoaded = true;
      await deps.tokens.set(body.token).catch(() => undefined);
    }
    bootstrapped = true;
  };

  const ensure = async () => {
    if (await hasSession()) return;
    inflight ??= bootstrap().finally(() => {
      inflight = null;
    });
    await inflight;
  };

  const reset = async () => {
    bootstrapped = false;
    token = undefined;
    tokenLoaded = true;
    if (deps.mode === "bearer") await deps.tokens.clear().catch(() => undefined);
  };

  const adopt = async (next: string) => {
    bootstrapped = true;
    if (deps.mode !== "bearer") return;
    token = next;
    tokenLoaded = true;
    await deps.tokens.set(next).catch(() => undefined);
  };

  const headers = async (method: string) => {
    await ensure();
    return authHeaders({
      mode: deps.mode,
      method,
      csrf: readCookie(CSRF_COOKIE, deps.cookies()),
      token,
    });
  };

  const send = async (input: Request) => {
    const extra = await headers(input.method);
    const h = new Headers(input.headers);
    for (const [k, v] of Object.entries(extra)) h.set(k, v);
    // The UI stops waiting after `timeoutMs` (the request becomes an error React Query can show).
    return withTimeout(
      deps.fetch(new Request(input, { headers: h, credentials: "include" })),
      timeoutMs,
      `${input.method} ${new URL(input.url).pathname}`,
    );
  };

  const shouldRebootstrap = async (res: Response): Promise<boolean> => {
    if (res.status === 401) return true;
    if (res.status !== 403 || deps.mode !== "cookie") return false;
    const body = (await res
      .clone()
      .json()
      .catch(() => null)) as { code?: string } | null;
    return body?.code === "CSRF_TOKEN_INVALID";
  };

  return {
    ensure,
    reset,
    adopt,
    headers,
    async fetch(input) {
      const retry = input.clone();
      const res = await send(input);
      if (!(await shouldRebootstrap(res))) return res;
      await reset();
      // A cookie session may still look present via a stale bm_csrf: force a new bootstrap.
      inflight ??= bootstrap().finally(() => {
        inflight = null;
      });
      await inflight;
      return send(retry);
    },
  };
}
