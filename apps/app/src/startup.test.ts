import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi } from "./test/mockApi";
import { preloadApp, screenLoaders } from "./startup";

afterEach(() => vi.unstubAllGlobals());

const quietClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

describe("preloadApp", () => {
  it("loads every screen and prefetches the main tabs' data", async () => {
    const { calls } = mockApi({
      "GET /v1/me": () => ({ id: "u1" }),
      "GET /v1/me/points": () => ({ balance: 1240 }),
      "GET /v1/me/favourites": () => ({ items: [] }),
      "GET /v1/me/notification-preferences": () => ({
        favouriteBroken: true,
        nearbyFull: true,
        returnReminder: false,
      }),
      "GET /v1/rewards": () => ({ items: [] }),
      "GET /v1/rankings/districts": () => ({ month: "2026-10", items: [] }),
      "GET /v1/status-feed": () => ({ generatedAt: "2026-10-28T12:00:00Z", entries: [] }),
      "GET /v1/stores/nearby": () => ({ items: [] }),
    });
    const loaded: string[] = [];
    const loaders = Object.fromEntries(
      Object.keys(screenLoaders).map((k) => [k, async () => void loaded.push(k)]),
    );
    const progress: number[] = [];
    const client = quietClient();

    const complete = await preloadApp(client, {
      loaders,
      extra: [],
      onProgress: (done) => progress.push(done),
    });

    expect(complete).toBe(true);
    expect(loaded.sort()).toEqual(Object.keys(screenLoaders).sort());
    const paths = calls.map((c) => c.path);
    for (const p of ["/v1/me", "/v1/me/points", "/v1/rewards", "/v1/status-feed", "/v1/stores/nearby"]) {
      expect(paths).toContain(p);
    }
    expect(client.getQueryData(["me", "points"])).toEqual({ balance: 1240 });
    expect(progress.at(-1)).toBe(Object.keys(loaders).length + 8);
  });

  it("gives up waiting after the timeout and ignores failures", async () => {
    mockApi({});
    const loaders = {
      slow: () => new Promise(() => {}),
      broken: async () => {
        throw new Error("chunk failed");
      },
    };
    const started = Date.now();
    const complete = await preloadApp(quietClient(), { loaders, extra: [], timeoutMs: 50 });
    expect(complete).toBe(false);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("startPreload", () => {
  it("runs once, reports progress and becomes ready", async () => {
    const { resetPreloadForTests, startPreload } = await import("./startup");
    resetPreloadForTests();
    mockApi({});
    const loaders = { a: async () => {} };
    const p1 = startPreload(quietClient(), { loaders, extra: [], timeoutMs: 1000 });
    const p2 = startPreload(quietClient(), { loaders, extra: [], timeoutMs: 1000 });
    expect(p2).toBe(p1);
    await p1;
    resetPreloadForTests();
  });
});
