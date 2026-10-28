/**
 * OpenStreetMap → catalog (change import-bottle-machines-osm). Pure functions: Overpass elements
 * for return machines become one location (`stores`) and one machine each. Data © OpenStreetMap
 * contributors, ODbL.
 */
import type { ContainerType, OpeningHours, OpeningInterval } from "@bottlemap/domain";
import type { MachineInput, StoreInput } from "./types";

export const OSM_ATTRIBUTION = "© OpenStreetMap contributors (ODbL)";

/**
 * All return machines in Poland. `vending` may list several values ("bottle_return;can_return"),
 * and it is often set on the shop itself rather than on a separate `amenity=vending_machine` node,
 * so the query does not require any `amenity` (about half of the Polish objects have none).
 */
export const OSM_RETURN_MACHINES_QUERY = `
[out:json][timeout:180];
area["ISO3166-1"="PL"][admin_level=2]->.pl;
(
  nwr["vending"~"(^|;)(bottle_return|can_return)(;|$)"](area.pl);
  nwr["amenity"="reverse_vending_machine"](area.pl);
);
out center tags;
`;

export interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export interface OsmLocation {
  store: StoreInput;
  machine: MachineInput;
}

const DAY_CODES = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const ALL_DAY: OpeningInterval[] = [{ open: 0, close: 1440 }];
const emptyWeek = (): OpeningHours => [[], [], [], [], [], [], []];

const minutes = (hhmm: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h > 24 || min > 59 ? null : h * 60 + min;
};

/**
 * Parses the common subset of OSM `opening_hours`: "24/7", "Mo-Sa 06:00-23:00; Su 10:00-20:00",
 * "Mo,We 08:00-12:00,13:00-17:00", "Su off". Returns null when the value is missing or uses syntax
 * outside that subset (public holidays, months, comments…), so callers never invent hours.
 */
export function parseOpeningHours(value: string | undefined): OpeningHours | null {
  if (!value?.trim()) return null;
  const v = value.trim();
  if (v === "24/7") return [ALL_DAY, ALL_DAY, ALL_DAY, ALL_DAY, ALL_DAY, ALL_DAY, ALL_DAY];
  const week = emptyWeek();
  let matchedAny = false;
  for (const raw of v.split(";")) {
    const rule = raw.trim();
    if (!rule) continue;
    const m =
      /^([A-Za-z]{2}(?:\s*[-,]\s*[A-Za-z]{2})*)\s+(off|closed|(?:\d{1,2}:\d{2}-\d{1,2}:\d{2}\s*,?\s*)+)$/.exec(
        rule,
      );
    if (!m) return null;
    const days = new Set<number>();
    for (const part of m[1]!.replace(/\s/g, "").split(",")) {
      const [from, to] = part.split("-");
      const start = DAY_CODES.indexOf(from!);
      const end = to === undefined ? start : DAY_CODES.indexOf(to);
      if (start < 0 || end < 0) return null;
      for (let i = start; ; i = (i + 1) % 7) {
        days.add(i);
        if (i === end) break;
      }
    }
    const intervals: OpeningInterval[] = [];
    if (m[2] !== "off" && m[2] !== "closed") {
      for (const span of m[2]!
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)) {
        const [a, b] = span.split("-");
        const open = minutes(a!);
        let close = minutes(b!);
        if (open === null || close === null) return null;
        if (close <= open) close += 1440; // past midnight
        intervals.push({ open, close });
      }
    }
    for (const d of days) week[d] = intervals;
    matchedAny = true;
  }
  return matchedAny ? week : null;
}

const yes = (v: string | undefined) => v === "yes" || v === "only";

/** Accepted containers from `recycling:*` and `vending`; a bottle return machine takes PET by default. */
export function acceptedContainers(tags: Record<string, string>): ContainerType[] {
  const vending = (tags.vending ?? "").split(";").map((s) => s.trim());
  const no = (v: string | undefined) => v === "no";
  const out = new Set<ContainerType>();
  const petTagged = yes(tags["recycling:plastic_bottles"]) || yes(tags["recycling:PET_bottles"]);
  const petExcluded = no(tags["recycling:plastic_bottles"]) || no(tags["recycling:PET_bottles"]);
  // "bottle_return" means plastic bottles unless explicitly excluded.
  if (petTagged || (vending.includes("bottle_return") && !petExcluded)) out.add("PET");
  if (yes(tags["recycling:cans"]) || yes(tags["recycling:beverage_cans"]) || vending.includes("can_return")) {
    out.add("CAN");
  }
  if (yes(tags["recycling:glass_bottles"]) || yes(tags["recycling:glass"])) out.add("GLASS");
  if (out.size === 0) out.add("PET");
  return (["PET", "CAN", "GLASS"] as ContainerType[]).filter((c) => out.has(c));
}

/** Converts one Overpass element; returns null for elements without coordinates. */
export function osmElementToLocation(e: OverpassElement): OsmLocation | null {
  const lat = e.lat ?? e.center?.lat;
  const lng = e.lon ?? e.center?.lon;
  if (lat === undefined || lng === undefined) return null;
  const t = e.tags ?? {};
  const externalId = `osm:${e.type}/${e.id}`;
  const chain = t.brand ?? t.operator ?? null;
  const street = [t["addr:street"] ?? t["addr:place"], t["addr:housenumber"]].filter(Boolean).join(" ");
  const hours = parseOpeningHours(t.opening_hours);
  const name = street || t.name || (chain ? `Butelkomat ${chain}` : "Butelkomat");
  return {
    store: {
      externalId,
      name,
      address: street || t.name || "(brak adresu)",
      city: t["addr:city"] ?? "",
      district: t["addr:suburb"] ?? t["addr:district"] ?? null,
      location: { lat, lng },
      openingHours: hours ?? emptyWeek(),
      source: "osm",
      chain,
      hoursKnown: hours !== null,
    },
    machine: { externalId, storeExternalId: externalId, accepts: acceptedContainers(t) },
  };
}

/** Converts a whole Overpass response, dropping elements without coordinates and duplicates. */
export function parseOverpass(elements: OverpassElement[]): OsmLocation[] {
  const seen = new Set<string>();
  const out: OsmLocation[] = [];
  for (const e of elements) {
    const loc = osmElementToLocation(e);
    if (!loc || seen.has(loc.store.externalId)) continue;
    seen.add(loc.store.externalId);
    out.push(loc);
  }
  return out;
}
