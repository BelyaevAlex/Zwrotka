import { describe, expect, it, vi } from "vitest";
import {
  acceptedContainers,
  osmElementToLocation,
  parseOpeningHours,
  parseOverpass,
} from "../src/modules/catalog/osm";
import { fetchOverpass, importOsmLocations } from "../src/modules/catalog/osm-import";
import { toSummary } from "../src/modules/catalog/summaries";
import type { CatalogWriter } from "../src/modules/catalog/writer";

const lidl = {
  type: "node" as const,
  id: 101,
  lat: 51.76,
  lon: 19.45,
  tags: {
    amenity: "vending_machine",
    vending: "bottle_return;can_return",
    brand: "Lidl",
    "addr:street": "Piotrkowska",
    "addr:housenumber": "200",
    "addr:city": "Łódź",
    opening_hours: "Mo-Sa 06:00-22:00; Su off",
  },
};
const bare = { type: "node" as const, id: 102, lat: 52.23, lon: 21.01, tags: { vending: "bottle_return" } };

describe("OSM parser", () => {
  it("maps an element to one location and one machine", () => {
    const loc = osmElementToLocation(lidl)!;
    expect(loc.store).toMatchObject({
      externalId: "osm:node/101",
      name: "Piotrkowska 200",
      city: "Łódź",
      source: "osm",
      chain: "Lidl",
      hoursKnown: true,
    });
    expect(loc.machine).toEqual({
      externalId: "osm:node/101",
      storeExternalId: "osm:node/101",
      accepts: ["PET", "CAN"],
    });
  });

  it("never invents opening hours or addresses", () => {
    const loc = osmElementToLocation(bare)!;
    expect(loc.store.hoursKnown).toBe(false);
    expect(loc.store.openingHours.every((d) => d.length === 0)).toBe(true);
    expect(loc.store.name).toBe("Butelkomat");
    expect(loc.store.address).toBe("(brak adresu)");
    expect(loc.machine.accepts).toEqual(["PET"]);
  });

  it("uses way centres and drops elements without coordinates and duplicates", () => {
    const way = { type: "way" as const, id: 7, center: { lat: 50, lon: 20 }, tags: {} };
    const noCoords = { type: "node" as const, id: 8, tags: {} };
    expect(parseOverpass([lidl, lidl, way, noCoords]).map((l) => l.store.externalId)).toEqual([
      "osm:node/101",
      "osm:way/7",
    ]);
  });

  it("parses the common opening_hours subset", () => {
    expect(parseOpeningHours("24/7")![0]).toEqual([{ open: 0, close: 1440 }]);
    const h = parseOpeningHours("Mo-Fr 06:00-23:00; Sa 07:00-22:00; Su off")!;
    expect(h[0]).toEqual([{ open: 360, close: 1380 }]);
    expect(h[5]).toEqual([{ open: 420, close: 1320 }]);
    expect(h[6]).toEqual([]);
    expect(parseOpeningHours("Mo,We 08:00-12:00,13:00-17:00")![2]).toHaveLength(2);
    expect(parseOpeningHours("Fr 22:00-02:00")![4]).toEqual([{ open: 1320, close: 1560 }]);
  });

  it("returns null for unsupported or missing opening_hours", () => {
    expect(parseOpeningHours(undefined)).toBeNull();
    expect(parseOpeningHours("Mo-Fr 08:00-20:00; PH off")).toBeNull();
    expect(parseOpeningHours("sunrise-sunset")).toBeNull();
  });

  it("reads accepted containers from recycling tags", () => {
    expect(
      acceptedContainers({ "recycling:glass_bottles": "yes", "recycling:plastic_bottles": "yes" }),
    ).toEqual(["PET", "GLASS"]);
    expect(acceptedContainers({ vending: "can_return" })).toEqual(["CAN"]);
    expect(
      acceptedContainers({
        vending: "bottle_return",
        "recycling:plastic_bottles": "no",
        "recycling:glass_bottles": "yes",
      }),
    ).toEqual(["GLASS"]);
  });
});

describe("unknown hours in the API", () => {
  it("reports the location as open with no closing time", () => {
    const loc = osmElementToLocation(bare)!;
    const summary = toSummary(
      {
        id: "s1",
        name: loc.store.name,
        address: loc.store.address,
        city: loc.store.city,
        district: null,
        location: loc.store.location,
        openingHours: loc.store.openingHours,
        open24h: false,
        hoursKnown: false,
        machines: [{ id: "m1", accepts: ["PET"] }],
      },
      { now: new Date("2026-10-28T23:30:00Z"), statuses: new Map() },
    );
    expect(summary).toMatchObject({ open: true, open24h: false, openUntil: null });
  });
});

describe("fetchOverpass", () => {
  it("retries a busy server, then moves to the next mirror", async () => {
    const busy = new Response("<p>The server is probably too busy</p>", { status: 504 });
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(busy)
      .mockResolvedValueOnce(new Response("<p>too busy</p>", { status: 504 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ elements: [lidl] }), { status: 200 }));
    const sleep = vi.fn(async () => {});
    const elements = await fetchOverpass({ mirrors: ["https://a", "https://b"], attempts: 2, fetch, sleep });
    expect(elements).toHaveLength(1);
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(["https://a", "https://a", "https://b"]);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("skips a mirror whose data is stale", async () => {
    const body = (base: string) =>
      new Response(JSON.stringify({ osm3s: { timestamp_osm_base: base }, elements: [lidl] }), {
        status: 200,
      });
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(body("2026-01-01T00:00:00Z"))
      .mockResolvedValueOnce(body("2026-10-28T19:00:00Z"));
    const elements = await fetchOverpass({
      mirrors: ["https://stale", "https://fresh"],
      fetch,
      sleep: async () => {},
      now: () => new Date("2026-10-28T20:00:00Z"),
    });
    expect(elements).toHaveLength(1);
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(["https://stale", "https://fresh"]);
  });

  it("fails with all errors when every mirror is down", async () => {
    const fetch = vi.fn(async () => new Response("nope", { status: 400 }));
    await expect(fetchOverpass({ mirrors: ["https://a"], fetch, sleep: async () => {} })).rejects.toThrow(
      /Overpass unavailable: https:\/\/a 400/,
    );
  });
});

function fakeWriter(active: number) {
  const calls: Record<string, unknown[]> = {};
  const writer: CatalogWriter = {
    upsertStores: async (s) => ((calls.stores = s), s.map((x) => x.externalId)),
    upsertMachines: async (m) => ((calls.machines = m), m.map((x) => x.externalId)),
    closeMissingStores: async (seen, source) => ((calls.close = [seen, source]), []),
    deactivateMissingMachines: async () => [],
    activeStoreCount: async (source) => ((calls.count = [source]), active),
    machineIdsByExternal: async () => new Map(),
  };
  return { writer, calls };
}

describe("importOsmLocations", () => {
  it("upserts stores then machines and closes only vanished OSM locations", async () => {
    const { writer, calls } = fakeWriter(1);
    const result = await importOsmLocations(writer, parseOverpass([lidl, bare]));
    expect(result).toMatchObject({ locations: 2, storesChanged: 2, machinesChanged: 2 });
    expect(calls.count).toEqual(["osm"]);
    expect(calls.close).toEqual([["osm:node/101", "osm:node/102"], "osm"]);
  });

  it("refuses a truncated import", async () => {
    const { writer, calls } = fakeWriter(2000);
    await expect(importOsmLocations(writer, parseOverpass([lidl]))).rejects.toThrow(/looks truncated/);
    expect(calls.stores).toBeUndefined();
  });
});
