/**
 * Demo data for `VITE_DEMO=1`: plausible Żabka stores around ul. Piotrkowska in Łódź with mixed
 * machine statuses. Generated deterministically so screenshots and reloads look the same.
 */
import type { MachineStatus, StoreDetail } from "@bottlemap/contracts";

type Status = MachineStatus["status"];
type Accepts = StoreDetail["machines"][number]["accepts"];
type OpeningHours = StoreDetail["openingHours"];

export interface DemoStore {
  detail: StoreDetail;
  machineId: string;
  /** Minutes before "now" of the latest agreeing evidence. */
  confirmedMinAgo: number;
}

const STREETS = [
  "Piotrkowska 112",
  "Zielona 8",
  "Kościuszki 41",
  "Narutowicza 27",
  "Zachodnia 63",
  "Sienkiewicza 85",
  "Wólczańska 120",
  "Gdańska 54",
  "Traugutta 9",
  "Kilińskiego 102",
  "Jaracza 18",
  "Więckowskiego 33",
  "Legionów 70",
  "Próchnika 12",
  "Tuwima 46",
  "Nawrot 21",
  "Struga 5",
  "Zamenhofa 15",
  "Żeromskiego 94",
  "Piotrkowska 217",
  "Rewolucji 1905 r. 37",
  "Pomorska 60",
  "Mickiewicza 10",
  "Radwańska 29",
  "Wigury 14",
  "Andrzeja Struga 41",
  "Lipowa 52",
  "Ogrodowa 19",
  "Zgierska 31",
  "Wschodnia 48",
  "Kopernika 55",
  "Łąkowa 11",
  "Gdańska 128",
  "Piotrkowska 278",
  "Wierzbowa 6",
  "Sterlinga 24",
  "Tymienieckiego 3",
  "Czerwona 17",
  "Brzeźna 8",
  "Zielona 40",
];

const DISTRICTS = ["Śródmieście", "Polesie", "Bałuty", "Widzew", "Górna"];
const CENTER = { lat: 51.7592, lng: 19.456 };

/** Small deterministic PRNG (mulberry32). */
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hours = (open: number, close: number): OpeningHours =>
  Array.from({ length: 7 }, () => [{ open, close }]) as OpeningHours;

function makeStore(i: number, rand: () => number): DemoStore {
  const street = STREETS[i]!;
  // The two stores from the mockup sit where the mockup shows them; the rest are scattered ~3 km.
  const fixed: Record<number, { lat: number; lng: number }> = {
    0: { lat: CENTER.lat + 0.0011, lng: CENTER.lng + 0.0004 },
    1: { lat: CENTER.lat - 0.0028, lng: CENTER.lng + 0.0042 },
  };
  const location = fixed[i] ?? {
    lat: CENTER.lat + (rand() - 0.5) * 0.05,
    lng: CENTER.lng + (rand() - 0.5) * 0.08,
  };

  const statuses: Status[] = [
    "WORKING",
    "WORKING",
    "WORKING",
    "WORKING",
    "FULL",
    "FULL",
    "BROKEN",
    "UNKNOWN",
  ];
  const status: Status =
    i === 0 ? "WORKING" : i === 1 ? "FULL" : statuses[Math.floor(rand() * statuses.length)]!;
  const confidence =
    i === 0 ? 0.92 : status === "UNKNOWN" ? 0.4 : Math.round((0.6 + rand() * 0.38) * 100) / 100;
  const confirmedMinAgo = i === 0 ? 4 : Math.floor(2 + rand() * 90);

  const acceptsPool: Accepts[] = [["PET", "CAN"], ["PET", "CAN"], ["PET"], ["PET", "CAN", "GLASS"]];
  const accepts = i === 0 || i === 1 ? (["PET", "CAN"] as Accepts) : acceptsPool[Math.floor(rand() * 4)]!;
  const open24h = i !== 0 && i !== 1 && rand() < 0.15;
  const openingHours = open24h ? hours(0, 1440) : hours(6 * 60, 23 * 60);

  const machineId = `demo-m${i + 1}`;
  const now = Date.now();
  const machineStatus: MachineStatus = {
    machineId,
    status,
    confidence,
    queue: status === "WORKING" && rand() < 0.12,
    sources: ["reports"],
    computedAt: new Date(now).toISOString(),
    ...(status === "UNKNOWN" ? {} : { confirmedAt: new Date(now - confirmedMinAgo * 60_000).toISOString() }),
  };

  return {
    machineId,
    confirmedMinAgo,
    detail: {
      id: `demo-s${i + 1}`,
      name: street,
      address: `ul. ${street}, Łódź`,
      district: i === 0 || i === 1 ? "Śródmieście" : DISTRICTS[Math.floor(rand() * DISTRICTS.length)]!,
      // Fixed rotation (not `rand`) so the seeded statuses and locations stay as before.
      chain: DEMO_CHAINS[i % DEMO_CHAINS.length]!,
      location,
      open: true,
      open24h,
      openUntil: open24h ? null : "23:00",
      machines: [{ id: machineId, accepts, status: machineStatus }],
      openingHours,
    },
  };
}

/** Chains of the demo stores, in list order: the first rows match the Figma mock (Lidl, Biedronka, …). */
const DEMO_CHAINS = [
  "Lidl",
  "Biedronka",
  "Kaufland",
  "Dino",
  "Żabka",
  "Netto",
  "Carrefour",
  "Stokrotka",
  "Auchan",
];

export function createDemoStores(): DemoStore[] {
  const rand = rng(20261028);
  return STREETS.map((_, i) => makeStore(i, rand));
}

/** 24 hourly buckets that look like a busy machine: full in the evening, emptied at night. */
export function demoHistory(machineId: string, current: Status) {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const rand = rng(machineId.length * 7919 + machineId.charCodeAt(machineId.length - 1));
  const buckets = Array.from({ length: 24 }, (_, k) => {
    const hourStart = new Date(now.getTime() - (23 - k) * 3_600_000);
    const h = hourStart.getHours();
    let dominantStatus: Status = "WORKING";
    if (h >= 18 && h <= 20) dominantStatus = rand() < 0.6 ? "FULL" : "WORKING";
    else if (h >= 13 && h <= 14 && rand() < 0.3) dominantStatus = "FULL";
    else if (h >= 1 && h <= 5) dominantStatus = rand() < 0.5 ? "UNKNOWN" : "WORKING";
    if (rand() < 0.04) dominantStatus = "BROKEN";
    if (k >= 22) dominantStatus = k === 23 ? current : "UNKNOWN";
    const reportCount = h >= 1 && h <= 5 ? 0 : Math.floor(rand() * 2);
    return { hourStart: hourStart.toISOString(), dominantStatus, reportCount };
  });
  return {
    machineId,
    window: "24h" as const,
    buckets,
    totalReports: buckets.reduce((s, b) => s + b.reportCount, 0),
  };
}
