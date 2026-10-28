import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { ExternalMachine, ExternalStore, ExternalTelemetry, ZabkaPort, ZappkaPort } from "./types";

/** Fixture shape: synthetic stores in the assumed Żabka format (see scripts/generate-fake-fixture.ts). */
export interface FakeFixture {
  stores: ExternalStore[];
  machines: ExternalMachine[];
}

export const DEFAULT_FIXTURE_URL = new URL("../../../../fixtures/zabka-stores.json", import.meta.url);

export function loadFixture(url: URL = DEFAULT_FIXTURE_URL): FakeFixture {
  return JSON.parse(readFileSync(url, "utf8")) as FakeFixture;
}

export interface FakeZabkaOptions {
  fixture: FakeFixture;
  /** Simulated telemetry samples per minute; 0 disables the telemetry capability. */
  telemetryPerMin: number;
  now?: () => Date;
  /** Enables the simulated Żappka capability (A5). */
  zappka?: boolean;
  seed?: number;
}

/** Deterministic PRNG so simulations are reproducible in tests. */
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

/** Upper bound for one telemetry pull, so a long outage does not produce a flood. */
const MAX_SAMPLES_PER_PULL = 2000;

class FakeZappka implements ZappkaPort {
  readonly linked = new Set<string>();
  private readonly credits = new Map<string, string>();

  async linkAccount(userRef: string, authorizationCode: string): Promise<void> {
    if (!authorizationCode) throw new Error("Żappka: empty authorization code");
    this.linked.add(userRef);
  }

  async creditReward(
    userRef: string,
    rewardId: string,
    idempotencyKey: string,
  ): Promise<{ reference: string }> {
    const existing = this.credits.get(idempotencyKey);
    if (existing) return { reference: existing };
    const reference =
      "ZP-" +
      createHash("sha256").update(`${userRef}:${rewardId}:${idempotencyKey}`).digest("hex").slice(0, 12);
    this.credits.set(idempotencyKey, reference);
    return { reference };
  }
}

/**
 * Development adapter (design D5): serves the fixture catalog and simulates telemetry with
 * slowly filling bins that get emptied and occasionally break.
 */
export class FakeZabkaAdapter implements ZabkaPort {
  readonly name = "fake";
  readonly webhooks = false;
  readonly zappka?: ZappkaPort;
  telemetry?: (since: Date) => AsyncIterable<ExternalTelemetry>;

  private stores: ExternalStore[];
  private machines: ExternalMachine[];
  private readonly fill = new Map<string, number>();
  private readonly random: () => number;
  private readonly now: () => Date;

  constructor(private readonly options: FakeZabkaOptions) {
    this.stores = [...options.fixture.stores];
    this.machines = [...options.fixture.machines];
    this.now = options.now ?? (() => new Date());
    this.random = mulberry32(options.seed ?? 42);
    if (options.zappka) this.zappka = new FakeZappka();
    if (options.telemetryPerMin > 0) this.telemetry = (since) => this.simulateTelemetry(since);
  }

  async *listStores(since?: Date): AsyncIterable<ExternalStore> {
    for (const s of this.stores) {
      if (since && s.updatedAt && new Date(s.updatedAt) <= since) continue;
      yield s;
    }
  }

  async *listMachines(storeId?: string): AsyncIterable<ExternalMachine> {
    for (const m of this.machines) if (!storeId || m.storeId === storeId) yield m;
  }

  /** Test/dev helper: simulates a store disappearing upstream. */
  removeStore(storeId: string): void {
    this.stores = this.stores.filter((s) => s.storeId !== storeId);
    this.machines = this.machines.filter((m) => m.storeId !== storeId);
  }

  /** Test/dev helper: simulates an upstream change to a store. */
  touchStore(storeId: string, patch: Partial<ExternalStore>): void {
    this.stores = this.stores.map((s) =>
      s.storeId === storeId ? { ...s, ...patch, updatedAt: this.now().toISOString() } : s,
    );
  }

  private async *simulateTelemetry(since: Date): AsyncIterable<ExternalTelemetry> {
    if (this.machines.length === 0) return;
    const now = this.now();
    const minutes = Math.max(0, (now.getTime() - since.getTime()) / 60_000);
    const count = Math.min(MAX_SAMPLES_PER_PULL, Math.round(minutes * this.options.telemetryPerMin));
    for (let i = 0; i < count; i++) {
      const machine = this.machines[Math.floor(this.random() * this.machines.length)]!;
      const at = new Date(since.getTime() + ((i + 1) / count) * (now.getTime() - since.getTime()));
      let level = this.fill.get(machine.machineId) ?? Math.floor(this.random() * 60);
      let emptied = false;
      level += Math.floor(this.random() * 8);
      if (level >= 100 && this.random() < 0.3) {
        level = 0;
        emptied = true;
      }
      level = Math.min(100, level);
      this.fill.set(machine.machineId, level);
      const broken = this.random() < 0.01;
      yield {
        machineId: machine.machineId,
        timestamp: at.toISOString(),
        fillLevel: level,
        errorCode: broken ? "E42_JAM" : null,
        ...(emptied ? { emptied: true } : {}),
      };
    }
  }
}
