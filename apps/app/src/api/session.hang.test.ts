import { describe, expect, it } from "vitest";
import { createSession, indexedDbTokenStore, memoryTokenStore, withTimeout } from "./session";

/** An IDBFactory whose open() never fires success/error/blocked — WebKit's hang. */
const hangingIdb = { open: () => ({}) } as unknown as IDBFactory;

describe("hang resilience (change api-hang-resilience)", () => {
  it("withTimeout rejects a promise that never settles", async () => {
    await expect(withTimeout(new Promise(() => {}), 20, "Thing")).rejects.toThrow(/Thing timed out/);
    await expect(withTimeout(Promise.resolve(1), 20, "Thing")).resolves.toBe(1);
  });

  it("falls back to memory when IndexedDB hangs", async () => {
    const store = indexedDbTokenStore({ idb: hangingIdb, timeoutMs: 20 });
    expect(await store.get()).toBeUndefined();
    await store.set("tok");
    expect(await store.get()).toBe("tok");
    await store.clear();
    expect(await store.get()).toBeUndefined();
  });

  it("a session with a hanging token store still bootstraps and sends requests", async () => {
    const seen: string[] = [];
    const session = createSession({
      mode: "bearer",
      apiUrl: "https://api.test",
      cookies: () => "",
      tokens: indexedDbTokenStore({ idb: hangingIdb, timeoutMs: 20 }),
      fetch: async (req) => {
        seen.push(new URL(req.url).pathname);
        return req.url.endsWith("/v1/auth/device")
          ? new Response(JSON.stringify({ token: "t1", userId: "u" }), { status: 200 })
          : new Response("{}", { status: 200 });
      },
    });
    const res = await session.fetch(new Request("https://api.test/v1/me"));
    expect(res.status).toBe(200);
    expect(seen).toEqual(["/v1/auth/device", "/v1/me"]);
  });

  it("turns a request that never answers into an error", async () => {
    const session = createSession({
      mode: "bearer",
      apiUrl: "https://api.test",
      cookies: () => "",
      tokens: memoryTokenStore(),
      requestTimeoutMs: 30,
      fetch: async (req) =>
        req.url.endsWith("/v1/auth/device")
          ? new Response(JSON.stringify({ token: "t1", userId: "u" }), { status: 200 })
          : new Promise<Response>(() => {}),
    });
    await expect(session.fetch(new Request("https://api.test/v1/me/points"))).rejects.toThrow(
      /GET \/v1\/me\/points timed out/,
    );
  });

  it("turns a hanging device bootstrap into an error", async () => {
    const session = createSession({
      mode: "bearer",
      apiUrl: "https://api.test",
      cookies: () => "",
      tokens: memoryTokenStore(),
      requestTimeoutMs: 30,
      fetch: () => new Promise<Response>(() => {}),
    });
    await expect(session.fetch(new Request("https://api.test/v1/me"))).rejects.toThrow(
      /Device bootstrap timed out/,
    );
  });
});
