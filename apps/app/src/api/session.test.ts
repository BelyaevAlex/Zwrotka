import { describe, expect, it, vi, type Mock } from "vitest";
import {
  authHeaders,
  createSession,
  getDeviceId,
  memoryTokenStore,
  readCookie,
  type SessionDeps,
} from "./session";

type FetchMock = Mock<(req: Request) => Promise<Response>>;

function deps(
  over: Partial<Omit<SessionDeps, "fetch">> & { fetch?: FetchMock } = {},
): SessionDeps & { fetch: FetchMock } {
  const store = new Map<string, string>();
  return {
    mode: "cookie" as const,
    apiUrl: "https://api.test",
    cookies: () => "",
    storage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    },
    tokens: memoryTokenStore(),
    fetch: vi.fn(async (_req: Request) => new Response("{}", { status: 200 })),
    ...over,
  };
}

const bootstrapResponse = () =>
  new Response(JSON.stringify({ token: "tok-1", userId: "u1" }), {
    headers: { "Content-Type": "application/json" },
  });

describe("readCookie / authHeaders", () => {
  it("reads and decodes one cookie", () => {
    expect(readCookie("bm_csrf", "a=1; bm_csrf=abc%3D; b=2")).toBe("abc=");
    expect(readCookie("bm_csrf", "a=1")).toBeUndefined();
  });

  it("sends X-CSRF-Token only on cookie-mode mutations", () => {
    expect(authHeaders({ mode: "cookie", method: "POST", csrf: "c" })).toEqual({ "X-CSRF-Token": "c" });
    expect(authHeaders({ mode: "cookie", method: "delete", csrf: "c" })).toEqual({ "X-CSRF-Token": "c" });
    expect(authHeaders({ mode: "cookie", method: "GET", csrf: "c" })).toEqual({});
  });

  it("uses Authorization in bearer mode and never the CSRF header", () => {
    expect(authHeaders({ mode: "bearer", method: "POST", csrf: "c", token: "t" })).toEqual({
      Authorization: "Bearer t",
    });
  });
});

describe("getDeviceId", () => {
  it("persists a random device id", () => {
    const m = new Map<string, string>();
    const s = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
    const a = getDeviceId(s);
    expect(a.length).toBeGreaterThanOrEqual(8);
    expect(getDeviceId(s)).toBe(a);
  });
});

describe("createSession (cookie mode)", () => {
  it("bootstraps once (single flight) with credentials and the device id", async () => {
    let cookie = "";
    const d = deps({
      cookies: () => cookie,
      fetch: vi.fn(async (req: Request) => {
        if (req.url.endsWith("/v1/auth/device")) {
          cookie = "bm_csrf=csrf-1";
          return bootstrapResponse();
        }
        return new Response("{}", { status: 200 });
      }),
    });
    const s = createSession(d);
    await Promise.all([s.ensure(), s.ensure(), s.ensure()]);
    const boots = d.fetch.mock.calls.filter(([r]) => r.url.endsWith("/v1/auth/device"));
    expect(boots).toHaveLength(1);
    const req = boots[0]![0];
    expect(req.method).toBe("POST");
    expect(req.credentials).toBe("include");
    expect(JSON.parse(await req.text()).deviceId).toMatch(/^web-/);
  });

  it("adds X-CSRF-Token from bm_csrf to mutating requests and includes credentials", async () => {
    const d = deps({ cookies: () => "bm_csrf=csrf-xyz" });
    const s = createSession(d);
    await s.fetch(new Request("https://api.test/v1/reports", { method: "POST", body: "{}" }));
    await s.fetch(new Request("https://api.test/v1/me"));
    const [post, get] = d.fetch.mock.calls.map(([r]) => r);
    expect(post!.headers.get("X-CSRF-Token")).toBe("csrf-xyz");
    expect(post!.headers.get("Authorization")).toBeNull();
    expect(post!.credentials).toBe("include");
    expect(get!.headers.get("X-CSRF-Token")).toBeNull();
    expect(get!.credentials).toBe("include");
  });

  it("re-bootstraps once on 401 and retries the request with its body", async () => {
    let n = 0;
    const d = deps({
      cookies: () => "bm_csrf=c",
      fetch: vi.fn(async (req: Request) => {
        if (req.url.endsWith("/v1/auth/device")) return bootstrapResponse();
        n++;
        return new Response(n === 1 ? "{}" : await req.text(), { status: n === 1 ? 401 : 200 });
      }),
    });
    const s = createSession(d);
    const res = await s.fetch(
      new Request("https://api.test/v1/reports", { method: "POST", body: '{"a":1}' }),
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('{"a":1}');
    expect(d.fetch.mock.calls.filter(([r]) => r.url.endsWith("/v1/auth/device"))).toHaveLength(1);
  });

  it("does not loop when the retry is also rejected", async () => {
    const d = deps({
      cookies: () => "bm_csrf=c",
      fetch: vi.fn(async (req: Request) =>
        req.url.endsWith("/v1/auth/device") ? bootstrapResponse() : new Response("{}", { status: 401 }),
      ),
    });
    const res = await createSession(d).fetch(new Request("https://api.test/v1/me"));
    expect(res.status).toBe(401);
    expect(d.fetch).toHaveBeenCalledTimes(3); // request, bootstrap, retry
  });

  it("treats 403 CSRF_TOKEN_INVALID as a stale session", async () => {
    let first = true;
    const d = deps({
      cookies: () => "bm_csrf=old",
      fetch: vi.fn(async (req: Request) => {
        if (req.url.endsWith("/v1/auth/device")) return bootstrapResponse();
        if (first) {
          first = false;
          return new Response(JSON.stringify({ code: "CSRF_TOKEN_INVALID" }), { status: 403 });
        }
        return new Response("{}", { status: 200 });
      }),
    });
    const res = await createSession(d).fetch(
      new Request("https://api.test/v1/reports", { method: "POST", body: "{}" }),
    );
    expect(res.status).toBe(200);
  });
});

describe("createSession (bearer mode)", () => {
  it("stores the token and sends Authorization without CSRF", async () => {
    const tokens = memoryTokenStore();
    const d = deps({
      mode: "bearer",
      tokens,
      cookies: () => "bm_csrf=ignored",
      fetch: vi.fn(async (req: Request) =>
        req.url.endsWith("/v1/auth/device") ? bootstrapResponse() : new Response("{}", { status: 200 }),
      ),
    });
    const s = createSession(d);
    await s.fetch(new Request("https://api.test/v1/reports", { method: "POST", body: "{}" }));
    const post = d.fetch.mock.calls.map(([r]) => r).find((r) => r.url.endsWith("/v1/reports"))!;
    expect(post.headers.get("Authorization")).toBe("Bearer tok-1");
    expect(post.headers.get("X-CSRF-Token")).toBeNull();
    expect(await tokens.get()).toBe("tok-1");
  });

  it("reuses a stored token without bootstrapping", async () => {
    const tokens = memoryTokenStore();
    await tokens.set("stored");
    const d = deps({ mode: "bearer", tokens });
    await createSession(d).fetch(new Request("https://api.test/v1/me"));
    expect(d.fetch).toHaveBeenCalledTimes(1);
    expect(d.fetch.mock.calls[0]![0].headers.get("Authorization")).toBe("Bearer stored");
  });
});
