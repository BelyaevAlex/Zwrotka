import type { Prediction } from "@bottlemap/contracts";
import {
  HOUR,
  HOURS_PER_WEEK,
  PREDICTION,
  buildHazardProfile,
  mergeProfiles,
  predict,
  shrunkHazard,
  type DisplayStatus,
  type HazardProfile,
  type MachineProfiles,
  type MachineState,
  type StateInterval,
} from "@bottlemap/domain";
import type { Redis } from "ioredis";
import type { CatalogService } from "../../services";
import type { PredictionRepo, Transition } from "./repo";

/** Raw (unshrunk) hazard profiles for the three transitions a prediction can need. */
export interface ProfileSet {
  /** FULL → WORKING */
  emptied: HazardProfile;
  /** WORKING → FULL */
  filled: HazardProfile;
  /** BROKEN → WORKING */
  repaired: HazardProfile;
}

export interface CachedMachineProfile extends ProfileSet {
  district: string | null;
  computedAt: string;
}

export const machineProfileKey = (machineId: string) => `prediction:profile:${machineId}`;
export const districtProfileKey = (district: string) => `prediction:district:${district}`;
/** Survives two missed hourly runs before predictions fall back to district / insufficient data. */
export const PROFILE_TTL_S = 3 * 3600;

const TRANSITIONS: Record<keyof ProfileSet, [MachineState, MachineState]> = {
  emptied: ["FULL", "WORKING"],
  filled: ["WORKING", "FULL"],
  repaired: ["BROKEN", "WORKING"],
};

const emptyProfile = (): HazardProfile => ({
  events: new Array(HOURS_PER_WEEK).fill(0),
  exposureHours: new Array(HOURS_PER_WEEK).fill(0),
  totalEvents: 0,
});
const emptySet = (): ProfileSet => ({
  emptied: emptyProfile(),
  filled: emptyProfile(),
  repaired: emptyProfile(),
});

const round = (x: number) => Math.round(x * 1e4) / 1e4;
const compact = (p: HazardProfile): HazardProfile => ({
  events: p.events.map(round),
  exposureHours: p.exposureHours.map(round),
  totalEvents: p.totalEvents,
});

/**
 * Turns one machine's ordered status changes into state intervals. Each change opens an
 * interval lasting until the next change (or `now`); UNKNOWN periods are left out, so a
 * transition across an UNKNOWN gap is not counted.
 */
export function timelineFromTransitions(transitions: Transition[], now: Date): StateInterval[] {
  const out: StateInterval[] = [];
  for (let i = 0; i < transitions.length; i++) {
    const t = transitions[i]!;
    if (t.status === "UNKNOWN") continue;
    const to = transitions[i + 1]?.at ?? now;
    if (to.getTime() <= t.at.getTime()) continue;
    const prev = out[out.length - 1];
    // Consecutive changes to the same state (e.g. confidence flaps) merge into one interval.
    if (prev && prev.state === t.status && prev.to.getTime() === t.at.getTime()) prev.to = to;
    else out.push({ state: t.status, from: t.at, to });
  }
  return out;
}

export function profilesFor(timeline: StateInterval[], now: Date): ProfileSet {
  const set = {} as ProfileSet;
  for (const [name, [from, to]] of Object.entries(TRANSITIONS) as [
    keyof ProfileSet,
    [MachineState, MachineState],
  ][])
    set[name] = buildHazardProfile(timeline, from, to, now);
  return set;
}

const mergeSet = (a: ProfileSet, b: ProfileSet): ProfileSet => ({
  emptied: mergeProfiles([a.emptied, b.emptied]),
  filled: mergeProfiles([a.filled, b.filled]),
  repaired: mergeProfiles([a.repaired, b.repaired]),
});

export interface RecomputeDeps {
  repo: PredictionRepo;
  redis: Redis;
  catalog: () => CatalogService;
}

/**
 * Hourly batch job (task 10.1): builds hour-of-week hazard profiles (EWMA over 8 weeks) from
 * status transitions, per machine and summed per district, and caches them in Redis. Requests
 * only combine cached profiles (empirical-Bayes shrinkage), never touch raw events.
 */
export async function recomputeProfiles(deps: RecomputeDeps, now: Date): Promise<{ machineIds: string[] }> {
  const since = new Date(now.getTime() - PREDICTION.windowWeeks * 7 * 24 * HOUR);
  const districts = new Map<string, ProfileSet>();
  const machineIds: string[] = [];
  let pipeline = deps.redis.pipeline();
  let pending = 0;

  const flush = async (machineId: string, rows: Transition[]) => {
    const profiles = profilesFor(timelineFromTransitions(rows, now), now);
    const district = (await deps.catalog().getMachine(machineId))?.district ?? null;
    if (district) districts.set(district, mergeSet(districts.get(district) ?? emptySet(), profiles));
    const cached: CachedMachineProfile = {
      district,
      computedAt: now.toISOString(),
      emptied: compact(profiles.emptied),
      filled: compact(profiles.filled),
      repaired: compact(profiles.repaired),
    };
    pipeline.set(machineProfileKey(machineId), JSON.stringify(cached), "EX", PROFILE_TTL_S);
    machineIds.push(machineId);
    if (++pending >= 500) {
      await pipeline.exec();
      pipeline = deps.redis.pipeline();
      pending = 0;
    }
  };

  let current: string | null = null;
  let rows: Transition[] = [];
  for await (const t of deps.repo.transitions(since)) {
    if (t.machineId !== current) {
      if (current !== null) await flush(current, rows);
      current = t.machineId;
      rows = [];
    }
    rows.push(t);
  }
  if (current !== null) await flush(current, rows);

  for (const [district, set] of districts) {
    const cached: ProfileSet = {
      emptied: compact(set.emptied),
      filled: compact(set.filled),
      repaired: compact(set.repaired),
    };
    pipeline.set(districtProfileKey(district), JSON.stringify(cached), "EX", PROFILE_TTL_S);
  }
  await pipeline.exec();
  return { machineIds };
}

/** Pure: prediction from cached raw profiles, shrinking the machine towards its district. */
export function predictFromProfiles(
  machineId: string,
  horizonMin: number,
  current: DisplayStatus,
  machine: ProfileSet | null,
  district: ProfileSet | null,
  now: Date,
): Prediction {
  const m = machine ?? emptySet();
  const d = district ?? emptySet();
  const profiles: MachineProfiles = {
    emptied: shrunkHazard(m.emptied, d.emptied),
    filled: shrunkHazard(m.filled, d.filled),
    repaired: shrunkHazard(m.repaired, d.repaired),
  };
  const clamp = (p: number | null) => (p === null ? null : Math.min(1, Math.max(0, p)));
  const p = predict(machineId, horizonMin, current, profiles, now);
  return { ...p, pAvailable: clamp(p.pAvailable), pEmptied: clamp(p.pEmptied) };
}

/** Reads cached profiles; memoises district profiles for batch use. */
export function profileReader(redis: Redis, catalog: () => CatalogService) {
  const districtMemo = new Map<string, Promise<ProfileSet | null>>();
  const parse = <T>(raw: string | null): T | null => (raw ? (JSON.parse(raw) as T) : null);
  return {
    /** Returns null when the machine is unknown to both the cache and the catalog. */
    async load(
      machineId: string,
    ): Promise<{ machine: ProfileSet | null; district: ProfileSet | null } | null> {
      const machine = parse<CachedMachineProfile>(await redis.get(machineProfileKey(machineId)));
      let districtName = machine?.district ?? null;
      if (!machine) {
        const ref = await catalog().getMachine(machineId);
        if (!ref) return null;
        districtName = ref.district;
      }
      let district: Promise<ProfileSet | null> = Promise.resolve(null);
      if (districtName) {
        district =
          districtMemo.get(districtName) ??
          redis.get(districtProfileKey(districtName)).then(parse<ProfileSet>);
        districtMemo.set(districtName, district);
      }
      return { machine, district: await district };
    },
  };
}
