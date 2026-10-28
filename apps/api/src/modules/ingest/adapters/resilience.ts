/**
 * Resilience around the upstream (task 5.4): quota-aware rate limiting, retries with exponential
 * backoff and a circuit breaker. An open circuit fails fast; the read path never calls the
 * adapter, so it keeps serving the last known catalog.
 */
import {
  collect,
  type ExternalBreakdown,
  type ExternalMachine,
  type ExternalStore,
  type ExternalTelemetry,
  type ZabkaPort,
  type ZappkaPort,
} from "./types";

export type Sleep = (ms: number) => Promise<void>;
const realSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class CircuitOpenError extends Error {
  readonly retryable = false;
  constructor() {
    super("Żabka API circuit is open; failing fast");
  }
}

const isRetryable = (err: unknown) => (err as { retryable?: boolean } | null)?.retryable !== false;

export interface RetryOptions {
  retries: number;
  baseMs: number;
  maxMs: number;
  sleep?: Sleep;
  random?: () => number;
}

/** Retries `fn` with exponential backoff and full jitter. Errors with `retryable: false` are not retried. */
export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions): Promise<T> {
  const sleep = opts.sleep ?? realSleep;
  const random = opts.random ?? Math.random;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= opts.retries || !isRetryable(err)) throw err;
      const cap = Math.min(opts.maxMs, opts.baseMs * 2 ** attempt);
      await sleep(Math.round(cap / 2 + (random() * cap) / 2));
    }
  }
}

export type CircuitState = "closed" | "open" | "half-open";

export interface CircuitOptions {
  /** The circuit opens once calls have been failing continuously for this long (spec: 10 min)… */
  failingForMs: number;
  /** …or after this many consecutive failures, whichever comes first. */
  maxConsecutiveFailures: number;
  /** How long to fail fast before letting one trial call through. */
  cooldownMs: number;
  now?: () => number;
  onOpen?: (info: { failures: number; since: Date; lastError: unknown }) => void;
  onClose?: () => void;
}

export class CircuitBreaker {
  private state: CircuitState = "closed";
  private failures = 0;
  private firstFailureAt: number | null = null;
  private openedAt = 0;
  private readonly now: () => number;

  constructor(private readonly opts: CircuitOptions) {
    this.now = opts.now ?? Date.now;
  }

  get current(): CircuitState {
    if (this.state === "open" && this.now() - this.openedAt >= this.opts.cooldownMs) return "half-open";
    return this.state;
  }

  async exec<T>(fn: () => Promise<T>): Promise<T> {
    const state = this.current;
    if (state === "open") throw new CircuitOpenError();
    try {
      const result = await fn();
      this.succeeded();
      return result;
    } catch (err) {
      if (err instanceof CircuitOpenError) throw err;
      this.failed(err, state === "half-open");
      throw err;
    }
  }

  private succeeded() {
    const wasOpen = this.state !== "closed";
    this.state = "closed";
    this.failures = 0;
    this.firstFailureAt = null;
    if (wasOpen) this.opts.onClose?.();
  }

  private failed(err: unknown, trial: boolean) {
    const t = this.now();
    this.failures++;
    this.firstFailureAt ??= t;
    const tooLong = t - this.firstFailureAt >= this.opts.failingForMs;
    const tooMany = this.failures >= this.opts.maxConsecutiveFailures;
    if (trial || tooLong || tooMany) {
      const wasClosed = this.state === "closed";
      this.state = "open";
      this.openedAt = t;
      if (wasClosed) {
        this.opts.onOpen?.({ failures: this.failures, since: new Date(this.firstFailureAt), lastError: err });
      }
    }
  }
}

/** Token bucket honouring the upstream quota (assumption A4: ≥ 1 req/s). */
export class QuotaLimiter {
  private tokens: number;
  private last: number;
  private readonly now: () => number;
  private readonly sleep: Sleep;

  constructor(
    private readonly ratePerSec: number,
    private readonly burst: number,
    opts: { now?: () => number; sleep?: Sleep } = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? realSleep;
    this.tokens = burst;
    this.last = this.now();
  }

  async acquire(): Promise<void> {
    for (;;) {
      const t = this.now();
      this.tokens = Math.min(this.burst, this.tokens + ((t - this.last) / 1000) * this.ratePerSec);
      this.last = t;
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      await this.sleep(Math.ceil(((1 - this.tokens) / this.ratePerSec) * 1000));
    }
  }
}

export interface ResilienceOptions {
  retry: RetryOptions;
  circuit: CircuitOptions;
  quota: { ratePerSec: number; burst: number };
  now?: () => number;
  sleep?: Sleep;
}

export const DEFAULT_RESILIENCE: Omit<ResilienceOptions, "circuit"> & {
  circuit: Omit<CircuitOptions, "onOpen" | "onClose">;
} = {
  retry: { retries: 4, baseMs: 500, maxMs: 30_000 },
  circuit: { failingForMs: 10 * 60_000, maxConsecutiveFailures: 20, cooldownMs: 60_000 },
  quota: { ratePerSec: 1, burst: 5 },
};

/**
 * Wraps a port so every upstream call goes through limiter → retry → circuit breaker.
 * Iterables are materialised per call so a failed page can be retried as a whole.
 */
export class ResilientZabkaPort implements ZabkaPort {
  readonly name: string;
  readonly webhooks?: boolean;
  readonly breaker: CircuitBreaker;
  readonly telemetry?: (since: Date) => AsyncIterable<ExternalTelemetry>;
  readonly zappka?: ZappkaPort;
  readonly reportBreakdown?: (report: ExternalBreakdown) => Promise<void>;
  private readonly limiter: QuotaLimiter;

  constructor(
    private readonly inner: ZabkaPort,
    private readonly opts: ResilienceOptions,
  ) {
    this.name = `resilient(${inner.name})`;
    this.webhooks = inner.webhooks;
    this.breaker = new CircuitBreaker({ now: opts.now, ...opts.circuit });
    this.limiter = new QuotaLimiter(opts.quota.ratePerSec, opts.quota.burst, {
      now: opts.now,
      sleep: opts.sleep,
    });
    const telemetry = inner.telemetry?.bind(inner);
    if (telemetry) this.telemetry = (since) => this.iterate(() => telemetry(since));
    const zappka = inner.zappka;
    if (zappka) {
      this.zappka = {
        linkAccount: (userRef, code) => this.call(() => zappka.linkAccount(userRef, code)),
        creditReward: (userRef, rewardId, key) =>
          this.call(() => zappka.creditReward(userRef, rewardId, key)),
      };
    }
    const report = inner.reportBreakdown?.bind(inner);
    if (report) this.reportBreakdown = (r) => this.call(() => report(r));
  }

  listStores(since?: Date): AsyncIterable<ExternalStore> {
    return this.iterate(() => this.inner.listStores(since));
  }

  listMachines(storeId?: string): AsyncIterable<ExternalMachine> {
    return this.iterate(() => this.inner.listMachines(storeId));
  }

  call<T>(fn: () => Promise<T>): Promise<T> {
    return this.breaker.exec(() =>
      withRetry(
        async () => {
          await this.limiter.acquire();
          return fn();
        },
        { sleep: this.opts.sleep, ...this.opts.retry },
      ),
    );
  }

  private async *iterate<T>(source: () => AsyncIterable<T>): AsyncIterable<T> {
    yield* await this.call(() => collect(source()));
  }
}
