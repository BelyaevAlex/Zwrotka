import { describe, expect, it, vi } from "vitest";
import { EtagCache, type FetchLike } from "./etag";

function response(status: number, body?: unknown, etag?: string) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (n: string) => (n.toLowerCase() === "etag" ? (etag ?? null) : null) },
    json: async () => body,
  };
}

describe("EtagCache", () => {
  it("sends If-None-Match and reuses the body on 304", async () => {
    const cache = new EtagCache<{ v: number }>();
    const fetchFn = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(response(200, { v: 1 }, '"a"'))
      .mockResolvedValueOnce(response(304));
    expect(await cache.fetch(fetchFn, "/feed", { Accept: "application/json" })).toEqual({ v: 1 });
    expect(await cache.fetch(fetchFn, "/feed", { Accept: "application/json" })).toEqual({ v: 1 });
    expect(fetchFn.mock.calls[0]![1].headers).toEqual({ Accept: "application/json" });
    expect(fetchFn.mock.calls[1]![1].headers).toEqual({ Accept: "application/json", "If-None-Match": '"a"' });
  });

  it("replaces the entry on a new 200 and throws on errors", async () => {
    const cache = new EtagCache<number>();
    const fetchFn = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(response(200, 1, '"a"'))
      .mockResolvedValueOnce(response(200, 2, '"b"'))
      .mockResolvedValueOnce(response(500));
    await cache.fetch(fetchFn, "/f");
    expect(await cache.fetch(fetchFn, "/f")).toBe(2);
    expect(cache.get("/f")?.etag).toBe('"b"');
    await expect(cache.fetch(fetchFn, "/f")).rejects.toThrow("HTTP 500");
  });

  it("fails a 304 without a cached body", async () => {
    const cache = new EtagCache<number>();
    await expect(cache.fetch(async () => response(304), "/f")).rejects.toThrow();
  });
});
