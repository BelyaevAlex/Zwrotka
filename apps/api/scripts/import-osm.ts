/**
 * OpenStreetMap import (task 5.2): fetches shops tagged `brand=Żabka` in Poland from the Overpass
 * API and writes them in the fake-adapter fixture format (fixtures/zabka-stores.osm.json).
 *
 * NOT run in CI or tests. Before running: respect the Overpass usage policy (one request, no
 * loops) and the ODbL licence (attribution "© OpenStreetMap contributors"; share-alike applies to
 * a derived database). OSM has no machine data, so machines are left empty (assumption A2 fallback).
 *
 *   pnpm --filter @bottlemap/api exec tsx scripts/import-osm.ts [--area "Łódź"] [--out path]
 */
import { writeFileSync } from "node:fs";

const OVERPASS_URL = process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const area = arg("area");
const out = arg("out") ?? new URL("../fixtures/zabka-stores.osm.json", import.meta.url).pathname;

const areaFilter = area
  ? `area["name"="${area.replace(/"/g, "")}"]["boundary"="administrative"]->.a;`
  : `area["ISO3166-1"="PL"][admin_level=2]->.a;`;

const query = `
[out:json][timeout:180];
${areaFilter}
(
  node["brand"="Żabka"](area.a);
  way["brand"="Żabka"](area.a);
);
out center tags;
`;

type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
const DAYS: Record<string, Weekday> = {
  Mo: "mon",
  Tu: "tue",
  We: "wed",
  Th: "thu",
  Fr: "fri",
  Sa: "sat",
  Su: "sun",
};
const ORDER = Object.keys(DAYS);

/** Best-effort parser for simple `opening_hours` values ("Mo-Sa 06:00-23:00; Su 10:00-20:00", "24/7"). */
export function parseOsmOpeningHours(value: string | undefined): Record<Weekday, string> {
  const result = Object.fromEntries(Object.values(DAYS).map((d) => [d, ""])) as Record<Weekday, string>;
  if (!value) {
    for (const d of Object.values(DAYS)) result[d] = "06:00-23:00"; // Żabka's typical hours
    return result;
  }
  if (value.trim() === "24/7") {
    for (const d of Object.values(DAYS)) result[d] = "00:00-24:00";
    return result;
  }
  for (const rule of value.split(";")) {
    const m = /^\s*([A-Za-z,-]+)\s+(\d{2}:\d{2}-\d{2}:\d{2}|off)\s*$/.exec(rule);
    if (!m) continue;
    const hours = m[2] === "off" ? "" : m[2]!;
    for (const part of m[1]!.split(",")) {
      const [from, to] = part.split("-");
      const start = ORDER.indexOf(from!);
      const end = to ? ORDER.indexOf(to) : start;
      if (start < 0 || end < 0) continue;
      for (let i = start; i <= end; i++) result[DAYS[ORDER[i]!]!] = hours;
    }
  }
  return result;
}

interface OverpassElement {
  type: "node" | "way";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

async function main() {
  const res = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": "bottlemap-osm-import/0.1",
    },
    body: new URLSearchParams({ data: query }),
  });
  if (!res.ok) throw new Error(`Overpass ${res.status}: ${await res.text()}`);
  const { elements } = (await res.json()) as { elements: OverpassElement[] };
  const stores = elements.flatMap((e) => {
    const lat = e.lat ?? e.center?.lat;
    const lon = e.lon ?? e.center?.lon;
    const t = e.tags ?? {};
    if (lat === undefined || lon === undefined) return [];
    const street = [t["addr:street"] ?? t["addr:place"], t["addr:housenumber"]].filter(Boolean).join(" ");
    return [
      {
        storeId: `OSM-${e.type}-${e.id}`,
        name: t.name ?? "Żabka",
        street: street || "(brak adresu)",
        city: t["addr:city"] ?? area ?? "",
        district: t["addr:suburb"] ?? null,
        lat,
        lon,
        openingHours: parseOsmOpeningHours(t.opening_hours),
        updatedAt: new Date().toISOString(),
      },
    ];
  });
  writeFileSync(
    out,
    JSON.stringify({ attribution: "© OpenStreetMap contributors (ODbL)", stores, machines: [] }, null, 2),
  );
  console.log(`wrote ${stores.length} stores to ${out}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
