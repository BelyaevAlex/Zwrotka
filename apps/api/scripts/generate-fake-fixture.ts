/**
 * Generates fixtures/zabka-stores.json: ~150 SYNTHETIC stores in Łódź and Warsaw in the assumed
 * Żabka API format (see src/modules/ingest/adapters/types.ts). Coordinates are scattered around
 * real streets but do not correspond to real Żabka stores. Deterministic (fixed seed).
 *
 *   pnpm --filter @bottlemap/api exec tsx scripts/generate-fake-fixture.ts
 */
import { writeFileSync } from "node:fs";

type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(20261028);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)]!;

interface City {
  code: string;
  name: string;
  center: [number, number];
  spread: [number, number];
  count: number;
  districts: string[];
  streets: string[];
}

const CITIES: City[] = [
  {
    code: "LDZ",
    name: "Łódź",
    center: [51.7592, 19.456],
    spread: [0.045, 0.07],
    count: 75,
    districts: ["Śródmieście", "Bałuty", "Górna", "Polesie", "Widzew"],
    streets: [
      "Piotrkowska",
      "Zielona",
      "Kilińskiego",
      "Narutowicza",
      "Zgierska",
      "Rzgowska",
      "Pabianicka",
      "Włókniarzy",
      "Retkińska",
      "Wólczańska",
      "Gdańska",
      "Legionów",
      "Pomorska",
      "Tuwima",
      "Żeromskiego",
      "Kościuszki",
      "Struga",
      "Limanowskiego",
      "Łagiewnicka",
      "Przybyszewskiego",
      "Dąbrowskiego",
      "Strykowska",
      "Paderewskiego",
      "Rokicińska",
      "Aleksandrowska",
    ],
  },
  {
    code: "WAW",
    name: "Warszawa",
    center: [52.2297, 21.0122],
    spread: [0.07, 0.1],
    count: 75,
    districts: [
      "Śródmieście",
      "Mokotów",
      "Wola",
      "Praga-Południe",
      "Praga-Północ",
      "Ochota",
      "Bielany",
      "Targówek",
      "Ursynów",
      "Żoliborz",
      "Bemowo",
      "Białołęka",
    ],
    streets: [
      "Marszałkowska",
      "Puławska",
      "Grójecka",
      "Górczewska",
      "Targowa",
      "Grochowska",
      "Mickiewicza",
      "Kondratowicza",
      "Wołoska",
      "Żelazna",
      "Chłodna",
      "Nowy Świat",
      "Świętokrzyska",
      "Waszyngtona",
      "Ostrobramska",
      "Modlińska",
      "Rakowiecka",
      "Wilcza",
      "Hoża",
      "Ząbkowska",
    ],
  },
];

const WEEKDAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

function openingHours(): Record<Weekday, string> {
  const r = random();
  if (r < 0.1) return Object.fromEntries(WEEKDAYS.map((d) => [d, "00:00-24:00"])) as Record<Weekday, string>;
  const late = r < 0.25;
  return {
    mon: "06:00-23:00",
    tue: "06:00-23:00",
    wed: "06:00-23:00",
    thu: "06:00-23:00",
    fri: late ? "06:00-01:00" : "06:00-23:00",
    sat: late ? "06:00-01:00" : "06:00-23:00",
    sun: random() < 0.8 ? "10:00-20:00" : "",
  };
}

const stores: unknown[] = [];
const machines: unknown[] = [];

/** Fixed stores used by tests and spec scenarios. */
const PINNED = [
  {
    city: "LDZ",
    street: "Piotrkowska 112",
    district: "Śródmieście",
    lat: 51.7613,
    lon: 19.4579,
    types: ["PET", "ALU"],
  },
  {
    city: "LDZ",
    street: "Zielona 8",
    district: "Śródmieście",
    lat: 51.7684,
    lon: 19.4512,
    types: ["PET", "ALU", "GLASS"],
  },
];

for (const city of CITIES) {
  for (let i = 1; i <= city.count; i++) {
    const storeId = `Z-${city.code}-${String(i).padStart(4, "0")}`;
    const pinned = PINNED.filter((p) => p.city === city.code)[i - 1];
    const lat = pinned?.lat ?? city.center[0] + (random() * 2 - 1) * city.spread[0];
    const lon = pinned?.lon ?? city.center[1] + (random() * 2 - 1) * city.spread[1];
    const street = pinned?.street ?? `${pick(city.streets)} ${1 + Math.floor(random() * 180)}`;
    const hours = pinned
      ? (Object.fromEntries(WEEKDAYS.map((d) => [d, "06:00-23:00"])) as Record<Weekday, string>)
      : openingHours();
    stores.push({
      storeId,
      name: "Żabka",
      street,
      city: city.name,
      district: pinned?.district ?? pick(city.districts),
      lat: Math.round(lat * 1e6) / 1e6,
      lon: Math.round(lon * 1e6) / 1e6,
      openingHours: hours,
      updatedAt: "2026-10-01T00:00:00.000Z",
    });
    if (pinned || random() < 0.9) {
      const types = pinned?.types ?? [
        "PET",
        ...(random() < 0.85 ? ["ALU"] : []),
        ...(random() < 0.3 ? ["GLASS"] : []),
      ];
      machines.push({ machineId: `M-${storeId}`, storeId, acceptedTypes: types });
    }
  }
}

const out = new URL("../fixtures/zabka-stores.json", import.meta.url);
writeFileSync(out, JSON.stringify({ stores, machines }, null, 2) + "\n");
console.log(`wrote ${stores.length} stores, ${machines.length} machines to ${out.pathname}`);
