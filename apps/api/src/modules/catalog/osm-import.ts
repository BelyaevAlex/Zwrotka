import type { Logger } from "pino";
import { OSM_RETURN_MACHINES_QUERY, parseOverpass, type OsmLocation, type OverpassElement } from "./osm";
import type { CatalogWriter } from "./writer";

export const OVERPASS_MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

export interface FetchOverpassOptions {
  query?: string;
  mirrors?: string[];
  /** Attempts per mirror. */
  attempts?: number;
  /** Base backoff; doubles per attempt. */
  backoffMs?: number;
  fetch?: FetchFn;
  sleep?: (ms: number) => Promise<void>;
  /** Mirrors can lag far behind OSM; responses with older data are rejected. */
  maxDataAgeDays?: number;
  now?: () => Date;
  log?: Pick<Logger, "warn" | "info">;
}

/** Overpass signals overload with 429/504 or an HTML page mentioning "too busy" / timeout. */
const retryable = (status: number, body: string) =>
  status === 429 || status === 502 || status === 503 || status === 504 || /too busy|timeout/i.test(body);

/**
 * Fetches return machines from Overpass, retrying overload errors with exponential backoff and
 * then moving to the next mirror. One request at a time, per the Overpass usage policy.
 */
export async function fetchOverpass(opts: FetchOverpassOptions = {}): Promise<OverpassElement[]> {
  const {
    query = OSM_RETURN_MACHINES_QUERY,
    mirrors = OVERPASS_MIRRORS,
    attempts = 3,
    backoffMs = 15_000,
    fetch: fetchFn = (url, init) => fetch(url, init),
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    maxDataAgeDays = 7,
    now = () => new Date(),
    log,
  } = opts;
  const errors: string[] = [];
  for (const url of mirrors) {
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const res = await fetchFn(url, {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            "user-agent": "bottlemap-osm-import/1.0 (pomoc@bottlemap.pl)",
          },
          body: new URLSearchParams({ data: query }),
        });
        const text = await res.text();
        if (res.ok && text.trimStart().startsWith("{")) {
          const body = JSON.parse(text) as {
            elements: OverpassElement[];
            osm3s?: { timestamp_osm_base?: string };
          };
          const base = body.osm3s?.timestamp_osm_base;
          const ageDays = base ? (now().getTime() - Date.parse(base)) / 86_400_000 : 0;
          if (ageDays <= maxDataAgeDays) return body.elements;
          errors.push(`${url} stale data (${base})`);
          log?.warn({ url, base }, "Overpass mirror data is stale, trying the next mirror");
          break;
        }
        errors.push(`${url} ${res.status}`);
        if (!retryable(res.status, text)) break;
      } catch (err) {
        errors.push(`${url} ${String(err)}`);
      }
      if (attempt < attempts) {
        const wait = backoffMs * 2 ** (attempt - 1);
        log?.warn({ url, attempt, wait }, "Overpass busy, retrying");
        await sleep(wait);
      }
    }
  }
  throw new Error(`Overpass unavailable: ${errors.join("; ")}`);
}

export interface ImportResult {
  locations: number;
  storesChanged: number;
  machinesChanged: number;
  deactivated: number;
}

/** Below this share of currently active OSM locations an import is treated as truncated. */
export const MIN_IMPORT_SHARE = 0.5;

/**
 * Writes OSM locations through the catalog writer (outbox events included), then deactivates OSM
 * locations that vanished upstream — unless the import looks truncated.
 */
export async function importOsmLocations(
  writer: CatalogWriter,
  locations: OsmLocation[],
): Promise<ImportResult> {
  const active = await writer.activeStoreCount("osm");
  if (active > 0 && locations.length < active * MIN_IMPORT_SHARE) {
    throw new Error(
      `Refusing to import: ${locations.length} OSM machines but ${active} are active (looks truncated)`,
    );
  }
  const storesChanged = await writer.upsertStores(locations.map((l) => l.store));
  const machinesChanged = await writer.upsertMachines(locations.map((l) => l.machine));
  const seen = locations.map((l) => l.store.externalId);
  const closed = await writer.closeMissingStores(seen, "osm");
  return {
    locations: locations.length,
    storesChanged: storesChanged.length,
    machinesChanged: machinesChanged.length,
    deactivated: closed.length,
  };
}

export { parseOverpass };
