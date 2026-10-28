import { hostname } from "node:os";
import type { Job, ModuleContext } from "./context";
import { runConsumer } from "./events/consumer";
import { pruneOutbox, relayOutbox } from "./events/outbox";
import { createRuntime } from "./runtime";
import { initTelemetry } from "./telemetry";

/** Runs `job` every `everyMs`, holding a Redis lock so only one worker runs each tick. */
async function runJob(ctx: ModuleContext, job: Job, signal: AbortSignal): Promise<void> {
  const lockKey = `lock:job:${job.name}`;
  while (!signal.aborted) {
    const started = Date.now();
    const acquired = await ctx.redis.set(lockKey, hostname(), "PX", Math.max(job.everyMs - 50, 100), "NX");
    if (acquired) {
      try {
        await job.run();
      } catch (err) {
        ctx.log.error({ err, job: job.name }, "job failed");
      }
    }
    const wait = Math.max(0, job.everyMs - (Date.now() - started));
    await new Promise((r) => setTimeout(r, wait));
  }
}

/** Core jobs owned by the event infrastructure. */
function coreJobs(ctx: ModuleContext): Job[] {
  return [
    {
      name: "outbox.relay",
      everyMs: 200,
      run: async () => {
        while ((await relayOutbox(ctx.sql, ctx.redis)) > 0);
      },
    },
    { name: "outbox.prune", everyMs: 3_600_000, run: () => pruneOutbox(ctx.sql) },
  ];
}

export async function startWorker(): Promise<void> {
  await initTelemetry("bottlemap-worker");
  const runtime = await createRuntime();
  const { ctx, modules } = runtime;
  const abort = new AbortController();
  const consumerName = `${hostname()}-${process.pid}`;

  const tasks: Promise<void>[] = [];
  for (const job of [...coreJobs(ctx), ...modules.flatMap((m) => m.jobs?.(ctx) ?? [])]) {
    tasks.push(runJob(ctx, job, abort.signal));
  }
  for (const consumer of modules.flatMap((m) => m.consumers?.(ctx) ?? [])) {
    tasks.push(
      runConsumer(ctx.redis, consumer, {
        consumerName,
        signal: abort.signal,
        onError: (err, event) => ctx.log.error({ err, event: event.type, id: event.id }, "consumer failed"),
      }),
    );
  }
  ctx.log.info({ jobs: tasks.length }, "worker started");

  const shutdown = async () => {
    abort.abort();
    await Promise.allSettled(tasks);
    await runtime.close();
    process.exit(0);
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}
