import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prgGeocoder } from "../src/modules/geocoding/prg";
import type { Runtime } from "../src/runtime";
import { hasInfra, infraRuntime } from "./helpers";

/**
 * The PRG geocoder against the real register. Skipped unless `address_points` has been loaded
 * (infra/prg/import.sh) — the table is empty on a fresh database, and a skipped test says that
 * more honestly than a passing one that asserts nothing.
 */
describe.skipIf(!hasInfra)("PRG geocoder (integration)", () => {
  let runtime: Runtime;
  let loaded = false;

  beforeAll(async () => {
    runtime = await infraRuntime([]);
    const [row] = await runtime.ctx.sql<{ n: number }[]>`
      select count(*)::int as n from (select 1 from address_points limit 1) t`;
    loaded = (row?.n ?? 0) > 0;
  });
  afterAll(() => runtime?.close());

  it("resolves an address the store catalogue does not contain, however it is spelled", async () => {
    if (!loaded) return;
    const geocoder = prgGeocoder(runtime.ctx.sql);
    // Białystok holds no BottleMap store, so this can only come from the address register.
    for (const q of [
      "Jurowiecka 1, Białystok",
      "ul. Jurowiecka 1, Bialystok",
      "Bialystok Jurowiecka 1",
      "jurowiecka 1 bialystok",
    ]) {
      const hits = await geocoder.search(q, 5);
      expect(
        hits.map((h) => h.label),
        q,
      ).toContain("Jurowiecka 1, 15-101 Białystok");
      const hit = hits.find((h) => h.label === "Jurowiecka 1, 15-101 Białystok")!;
      expect(hit.location.lat, q).toBeCloseTo(53.1365, 3);
      expect(hit.location.lng, q).toBeCloseTo(23.1633, 3);
    }
  });

  it("matches whole words, so a word inside another one is not a hit", async () => {
    if (!loaded) return;
    const geocoder = prgGeocoder(runtime.ctx.sql);
    // "dom" is a substring of "Radom"; a contains-match would offer Radom addresses for it.
    const hits = await geocoder.search("dom", 20);
    expect(hits.every((h) => !/radom/i.test(h.city))).toBe(true);
  });

  it("tells identically named villages apart by gmina", async () => {
    if (!loaded) return;
    const geocoder = prgGeocoder(runtime.ctx.sql);
    const hits = await geocoder.search("Nowa Wies 1", 10);
    // "Nowa Wieś 1" exists in dozens of gminas, so the point cannot be guessed: the caller has
    // to be offered the choice, and each option has to be distinguishable.
    expect(hits.length).toBeGreaterThan(1);
    expect(new Set(hits.map((h) => h.label)).size).toBe(hits.length);
    const villages = hits.filter((h) => h.city === "Nowa Wieś");
    expect(villages.length).toBeGreaterThan(1);
    expect(villages.every((h) => / \(gm\. .+\)$/.test(h.label))).toBe(true);
  });

  it("finds nothing for text that is not an address", async () => {
    if (!loaded) return;
    const geocoder = prgGeocoder(runtime.ctx.sql);
    expect(await geocoder.search("ul.", 5)).toEqual([]);
  });
});
