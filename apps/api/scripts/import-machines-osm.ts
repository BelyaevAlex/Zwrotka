/**
 * Imports every bottle/can return machine in Poland from OpenStreetMap into the catalog
 * (change import-bottle-machines-osm). Data © OpenStreetMap contributors, ODbL.
 *
 *   pnpm --filter @bottlemap/api import:osm                 # fetch from Overpass, write to DATABASE_URL
 *   pnpm --filter @bottlemap/api import:osm --dry-run       # fetch and print statistics only
 *   pnpm --filter @bottlemap/api import:osm --out osm.json  # also save the raw Overpass response
 *   pnpm --filter @bottlemap/api import:osm --file osm.json # import a saved response (no network)
 *
 * Run it at most daily (Overpass usage policy). Events go through the outbox, so the worker
 * refreshes the read model, Redis GEO index and tiles afterwards.
 */
import { readFileSync, writeFileSync } from "node:fs";
import pino from "pino";
import { loadConfig } from "../src/config";
import { createSql } from "../src/db";
import { fetchOverpass, importOsmLocations } from "../src/modules/catalog/osm-import";
import { OSM_ATTRIBUTION, parseOverpass, type OverpassElement } from "../src/modules/catalog/osm";
import { sqlCatalogWriter } from "../src/modules/catalog/writer";

const log = pino({ level: "info" });
const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const flag = (name: string) => process.argv.includes(`--${name}`);

const file = arg("file");
const elements: OverpassElement[] = file
  ? (JSON.parse(readFileSync(file, "utf8")) as { elements: OverpassElement[] }).elements
  : await fetchOverpass({ log });

const out = arg("out");
if (out) writeFileSync(out, JSON.stringify({ attribution: OSM_ATTRIBUTION, elements }));

const locations = parseOverpass(elements);
const byChain = new Map<string, number>();
for (const l of locations)
  byChain.set(l.store.chain ?? "(unknown)", (byChain.get(l.store.chain ?? "(unknown)") ?? 0) + 1);
log.info(
  {
    elements: elements.length,
    locations: locations.length,
    withHours: locations.filter((l) => l.store.hoursKnown).length,
    withAddress: locations.filter((l) => l.store.address !== "(brak adresu)").length,
    topChains: [...byChain.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10),
    attribution: OSM_ATTRIBUTION,
  },
  "parsed OpenStreetMap return machines",
);

if (!flag("dry-run")) {
  const sql = createSql(loadConfig().DATABASE_URL);
  try {
    const result = await importOsmLocations(sqlCatalogWriter(sql), locations);
    log.info(result, "imported into the catalog");
  } finally {
    await sql.end();
  }
}
