/**
 * In-browser fake of the BottleMap API for `VITE_DEMO=1`. It replaces `fetch` for `/v1/*` (and the
 * photo upload URL) so every screen works without a backend; state lives in memory and resets on
 * reload. Never loaded in a normal build (see main.tsx).
 */
import { addVoucher } from "../lib/vouchers";
import type {
  DistrictRanking,
  MachineStatus,
  Me,
  NotificationPreferences,
  PointsSummary,
  Prediction,
  ReportAccepted,
  ReportRequest,
  Redemption,
  Reward,
  StatusFeed,
  StoreDetail,
  StoreSummary,
} from "@bottlemap/contracts";
import { distanceM, levelFor, walkMinutes } from "@bottlemap/domain";
import { createDemoStores, demoHistory, type DemoStore } from "./data";
import { setDemoStoresGeoJson } from "./registry";

const UPLOAD_HOST = "demo-upload.bottlemap.invalid";
const LATENCY_MS = 120;

const REWARDS = [
  { id: "kawa-zabka", title: "Kawa w Żabce", cost: 1000, partner: "Żabka" },
  { id: "hot-dog", title: "Hot-dog", cost: 1200, partner: "Żabka" },
  { id: "bilet-mpk-20", title: "Bilet MPK 20 min", cost: 1500, partner: "MPK Łódź" },
  { id: "kupon-10", title: "Kupon 10 zł", cost: 2500, partner: "Żabka" },
];

interface DemoState {
  stores: DemoStore[];
  balance: number;
  pending: number;
  lifetime: number;
  reports: number;
  favourites: Set<string>;
  prefs: NotificationPreferences;
  me: Me;
  redemptions: Map<string, Redemption>;
}

function createState(stores: DemoStore[] = createDemoStores()): DemoState {
  return {
    stores,
    balance: 1240,
    pending: 0,
    lifetime: 1240,
    reports: 128,
    favourites: new Set(["demo-s1", "demo-s2", "demo-s3"]),
    prefs: { favouriteBroken: true, nearbyFull: true, returnReminder: false },
    me: {
      id: "demo-user",
      displayName: "Ola Kowalska",
      district: "Śródmieście",
      anonymousReports: false,
      zappkaLinked: true,
      zappkaAvailable: true,
      googleLinked: false,
      email: null,
      memberSince: "2026-03-01T10:00:00.000Z",
    },
    redemptions: new Map(),
  };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": status >= 400 ? "application/problem+json" : "application/json", ...headers },
  });

const problem = (status: number, code: string, title: string) =>
  json({ type: `https://api.bottlemap.pl/problems/${code.toLowerCase()}`, title, status, code }, status);

const noContent = () => new Response(null, { status: 204 });

function summary(store: DemoStore, from?: { lat: number; lng: number }): StoreSummary {
  const { openingHours: _hours, ...rest } = store.detail;
  if (!from) return rest;
  const d = distanceM(from, store.detail.location);
  return { ...rest, distanceM: Math.round(d), walkMin: walkMinutes(d) };
}

function matchesFilters(store: DemoStore, filters: string[]): boolean {
  const m = store.detail.machines[0]!;
  return filters.every((f) => {
    if (f === "works_now") return store.detail.open && m.status.status === "WORKING";
    if (f === "can") return m.accepts.includes("CAN");
    if (f === "glass") return m.accepts.includes("GLASS");
    if (f === "open_24h") return store.detail.open24h;
    return true;
  });
}

function prediction(machineId: string, status: MachineStatus["status"], horizonMin: number): Prediction {
  const base = { machineId, horizonMin };
  if (status === "FULL") return { ...base, pAvailable: 0.7, pEmptied: 0.7, basis: "profile" };
  if (status === "WORKING") return { ...base, pAvailable: 0.86, pEmptied: null, basis: "profile" };
  if (status === "BROKEN") return { ...base, pAvailable: 0.15, pEmptied: null, basis: "district_prior" };
  return { ...base, pAvailable: null, pEmptied: null, basis: "insufficient_data" };
}

function pointsSummary(s: DemoState): PointsSummary {
  const level = levelFor(s.lifetime);
  return {
    balance: s.balance,
    pending: s.pending,
    lifetime: s.lifetime,
    level: {
      id: level.id,
      name: level.name,
      progress: level.progress,
      next: level.next ? { ...level.next } : null,
    },
    stats: { reports: s.reports, depositRecoveredPln: 186.5, containersReturned: 373 },
  };
}

function rewards(s: DemoState): Reward[] {
  return REWARDS.map((r) => ({
    ...r,
    affordable: s.balance >= r.cost,
    ...(s.balance >= r.cost ? {} : { missing: r.cost - s.balance }),
  }));
}

function ranking(): DistrictRanking {
  const items = [
    { district: "Śródmieście", points: 18_420 },
    { district: "Widzew", points: 15_310 },
    { district: "Bałuty", points: 12_870 },
    { district: "Polesie", points: 9_640 },
    { district: "Górna", points: 7_150 },
  ];
  const max = items[0]!.points;
  const now = new Date();
  return {
    month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
    items: items.map((it, i) => ({ rank: i + 1, ...it, relative: it.points / max })),
  };
}

async function body<T>(req: Request): Promise<T> {
  const text = await req.text();
  return (text ? JSON.parse(text) : {}) as T;
}

/** Routes one demo API request. Exported for tests. */
export async function handleDemoRequest(s: DemoState, req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method.toUpperCase();
  const q = url.searchParams;
  const store = (id: string) => s.stores.find((x) => x.detail.id === id);
  const byMachine = (id: string) => s.stores.find((x) => x.machineId === id);
  const here = () =>
    q.get("lat") && q.get("lng") ? { lat: Number(q.get("lat")), lng: Number(q.get("lng")) } : undefined;
  const filters = (q.get("filters") ?? "").split(",").filter(Boolean);
  let m: RegExpMatchArray | null;

  if (url.hostname === UPLOAD_HOST) return new Response(null, { status: 200 });

  if (method === "POST" && path === "/v1/auth/device") return json({ token: "demo-token", userId: s.me.id });

  if (method === "POST" && path === "/v1/auth/google") {
    // Demo mode has no Google and no server to verify against, so any token "signs in" — enough
    // to see the signed-in state without wiring real credentials into a demo build.
    s.me = { ...s.me, displayName: "Ola Kowalska", googleLinked: true, email: "ola@example.com" };
    return json({
      token: "demo-token",
      userId: s.me.id,
      email: s.me.email,
      displayName: s.me.displayName,
    });
  }
  if (method === "POST" && path === "/v1/auth/logout") {
    s.me = {
      ...s.me,
      displayName: null,
      googleLinked: false,
      email: null,
    };
    return json({ ok: true });
  }

  if (method === "GET" && path === "/v1/stores/nearby") {
    const from = here()!;
    const limit = Number(q.get("limit") ?? 20);
    const items = s.stores
      .filter((x) => matchesFilters(x, filters))
      .map((x) => summary(x, from))
      .sort((a, b) => (a.distanceM ?? 0) - (b.distanceM ?? 0))
      .slice(0, limit);
    return json({ items });
  }
  if (method === "GET" && path === "/v1/stores") {
    const text = (q.get("q") ?? "").toLowerCase();
    const bbox = q.get("bbox")?.split(",").map(Number);
    const items = s.stores
      .filter((x) => matchesFilters(x, filters))
      .filter((x) => !text || `${x.detail.name} ${x.detail.address}`.toLowerCase().includes(text))
      .filter((x) => {
        if (!bbox || bbox.length !== 4) return true;
        const { lat, lng } = x.detail.location;
        return lng >= bbox[0]! && lat >= bbox[1]! && lng <= bbox[2]! && lat <= bbox[3]!;
      })
      .map((x) => summary(x, here()))
      .slice(0, Number(q.get("limit") ?? 20));
    return json({ items });
  }
  if (method === "GET" && path === "/v1/geocode") {
    // Demo mode has no address register, so the sample stores stand in as geocodable places —
    // enough to exercise "pick a starting point, then see what is near it".
    const tokens = (q.get("q") ?? "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean);
    const items = s.stores
      .filter((x) => tokens.every((t) => x.detail.address.toLowerCase().includes(t)))
      .slice(0, Number(q.get("limit") ?? 8))
      .map((x) => ({
        label: x.detail.address,
        city: x.detail.address.split(",").pop()?.trim() ?? "",
        street: null,
        number: "",
        postalCode: null,
        location: x.detail.location,
      }));
    return json({ items });
  }
  if (method === "GET" && (m = path.match(/^\/v1\/stores\/([^/]+)$/))) {
    const st = store(m[1]!);
    return st ? json(st.detail satisfies StoreDetail) : problem(404, "NOT_FOUND", "Store not found");
  }

  if (method === "GET" && path === "/v1/status-feed") {
    const feed: StatusFeed = {
      generatedAt: new Date().toISOString(),
      entries: s.stores.map((x) => {
        const st = x.detail.machines[0]!.status;
        return [
          x.machineId,
          st.status,
          Math.round(st.confidence * 100),
          st.queue ? 1 : 0,
          st.confirmedAt ? Math.floor(Date.parse(st.confirmedAt) / 1000) : null,
        ];
      }),
    };
    return json(feed, 200, { ETag: `"demo-${Date.now()}"` });
  }
  if (method === "GET" && (m = path.match(/^\/v1\/machines\/([^/]+)\/(status|history|prediction)$/))) {
    const st = byMachine(m[1]!);
    if (!st) return problem(404, "NOT_FOUND", "Machine not found");
    const status = st.detail.machines[0]!.status;
    if (m[2] === "status") return json(status);
    if (m[2] === "history") return json(demoHistory(st.machineId, status.status));
    return json(prediction(st.machineId, status.status, Number(q.get("horizon") ?? 60)));
  }

  if (method === "POST" && path === "/v1/reports") {
    const req2 = await body<ReportRequest>(req);
    const st = byMachine(req2.machineId);
    if (!st) return problem(404, "NOT_FOUND", "Machine not found");
    const machine = st.detail.machines[0]!;
    const now = new Date().toISOString();
    machine.status =
      req2.kind === "QUEUE"
        ? { ...machine.status, queue: true, computedAt: now }
        : {
            ...machine.status,
            status: req2.kind,
            confidence: Math.max(0.81, machine.status.status === req2.kind ? machine.status.confidence : 0),
            confirmedAt: now,
            computedAt: now,
          };
    s.pending += 10;
    s.reports += 1;
    const accepted: ReportAccepted = {
      reportId: `demo-r${s.reports}`,
      pendingPoints: 10,
      status: machine.status,
    };
    return json(accepted, 201);
  }
  if (method === "POST" && path === "/v1/uploads/photo") {
    return json(
      {
        photoKey: `demo/${Date.now()}.jpg`,
        uploadUrl: `https://${UPLOAD_HOST}/photo`,
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      },
      201,
    );
  }

  if (path === "/v1/me") {
    if (method === "GET") return json(s.me);
    if (method === "PATCH") {
      s.me = { ...s.me, ...(await body<Partial<Me>>(req)) };
      return json(s.me);
    }
    if (method === "DELETE") return noContent();
  }
  if (method === "GET" && path === "/v1/me/points") return json(pointsSummary(s));
  if (method === "GET" && path === "/v1/me/favourites") {
    return json({ items: s.stores.filter((x) => s.favourites.has(x.detail.id)).map((x) => summary(x)) });
  }
  if ((m = path.match(/^\/v1\/me\/favourites\/([^/]+)$/))) {
    if (method === "PUT") s.favourites.add(m[1]!);
    if (method === "DELETE") s.favourites.delete(m[1]!);
    return noContent();
  }
  if (path === "/v1/me/notification-preferences") {
    if (method === "PUT") s.prefs = await body<NotificationPreferences>(req);
    return json(s.prefs);
  }
  if (path === "/v1/me/push-tokens" || path === "/v1/me/location" || path === "/v1/me/zappka") {
    return noContent();
  }

  if (method === "GET" && path === "/v1/rewards") return json({ items: rewards(s) });
  if (method === "POST" && (m = path.match(/^\/v1\/rewards\/([^/]+)\/redeem$/))) {
    const key = req.headers.get("Idempotency-Key") ?? "";
    const previous = s.redemptions.get(key);
    if (previous) return json(previous);
    const reward = REWARDS.find((r) => r.id === m![1]);
    if (!reward) return problem(404, "NOT_FOUND", "Reward not found");
    if (s.balance < reward.cost) return problem(422, "INSUFFICIENT_POINTS", "Not enough points");
    s.balance -= reward.cost;
    const redemption: Redemption = {
      redemptionId: `demo-red-${s.redemptions.size + 1}`,
      rewardId: reward.id,
      balance: s.balance,
      fulfilment: {
        method: "coupon",
        couponCode: `DEMO-${reward.id.toUpperCase()}-${s.redemptions.size + 1}`,
      },
    };
    s.redemptions.set(key, redemption);
    return json(redemption);
  }
  if (method === "GET" && path === "/v1/rankings/districts") return json(ranking());

  return problem(404, "NOT_FOUND", `Demo API has no route for ${method} ${path}`);
}

/** Sample vouchers (as in the Figma "Portfel kaucji" / "Bony" screens) on the first demo visit. */
function seedDemoVouchers() {
  if (vouchersSeeded()) return;
  const day = (n: number) => new Date(Date.now() + n * 86_400_000);
  const ymd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  // Oldest first: addVoucher prepends.
  addVoucher(
    { chain: "Biedronka", amount: 2.5, code: "2900011122233", validUntil: ymd(day(33)), photo: null },
    { createdAt: day(-16).toISOString() },
  );
  addVoucher(
    { chain: "Kaufland", amount: 4, code: "2900044455566", validUntil: ymd(day(18)), photo: null },
    { createdAt: day(-11).toISOString() },
  );
  addVoucher(
    { chain: "Lidl", amount: 12.5, code: "2900077788899", validUntil: ymd(day(2)), photo: null },
    { createdAt: day(-7).toISOString() },
  );
  addVoucher(
    { chain: "Dino", amount: 6, code: "2900099900011", validUntil: ymd(day(26)), photo: null },
    { createdAt: day(-4).toISOString(), usedAt: day(-4).toISOString() },
  );
}

function vouchersSeeded(): boolean {
  try {
    return localStorage.getItem("bm.vouchers") !== null;
  } catch {
    return true;
  }
}

/** Installs the demo API in front of `fetch`. Must run before the API client is created. */
export function installDemoApi(stores?: DemoStore[]): void {
  const state = createState(stores);
  try {
    seedDemoVouchers();
  } catch {
    // storage unavailable: the library just starts empty
  }
  setDemoStoresGeoJson({
    type: "FeatureCollection",
    features: state.stores.map((x) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [x.detail.location.lng, x.detail.location.lat] },
      properties: {
        storeId: x.detail.id,
        machineId: x.machineId,
        machineIds: x.machineId,
        accepts: x.detail.machines[0]!.accepts.join(","),
        open24h: x.detail.open24h,
        chain: x.detail.chain ?? null,
      },
    })),
  });

  const realFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    const url = new URL(req.url, globalThis.location?.href);
    if (!url.pathname.startsWith("/v1/") && url.hostname !== UPLOAD_HOST) return realFetch(input, init);
    await new Promise((r) => setTimeout(r, LATENCY_MS));
    return handleDemoRequest(state, req);
  };
}

/** For tests. */
export const createDemoState = createState;
