export interface EtagEntry<T> {
  etag: string;
  data: T;
}

/** Minimal fetch signature so the cache can be unit-tested with a fake. */
export type FetchLike = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<{
  status: number;
  ok: boolean;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}>;

/**
 * Conditional-GET cache: sends `If-None-Match` with the last ETag and returns the cached
 * body on `304 Not Modified`. Used for the CDN-cached status feed polled by the map.
 */
export class EtagCache<T> {
  private entries = new Map<string, EtagEntry<T>>();

  get(url: string): EtagEntry<T> | undefined {
    return this.entries.get(url);
  }

  clear(): void {
    this.entries.clear();
  }

  async fetch(fetchFn: FetchLike, url: string, headers: Record<string, string> = {}): Promise<T> {
    const cached = this.entries.get(url);
    const res = await fetchFn(url, {
      headers: cached ? { ...headers, "If-None-Match": cached.etag } : headers,
    });
    if (res.status === 304) {
      if (cached) return cached.data;
      throw new Error("304 Not Modified without a cached body");
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const data = (await res.json()) as T;
    const etag = res.headers.get("ETag") ?? res.headers.get("etag");
    if (etag) this.entries.set(url, { etag, data });
    else this.entries.delete(url);
    return data;
  }
}
