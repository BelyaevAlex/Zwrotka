import type { CatalogWriter } from "../catalog/writer";
import type { CatalogSource } from "./models";
import type { IngestRepository } from "./repository";

export interface SyncResult {
  mode: "full" | "delta";
  stores: number;
  changedStores: number;
  changedMachines: number;
  closedStores: number;
}

/**
 * A full sync returning less than this share of the currently active stores is treated as an
 * upstream fault, not as mass closures (keeps the last known catalog on partial outages).
 */
export const MIN_FULL_SYNC_SHARE = 0.5;

export class SuspiciousSyncError extends Error {}

/**
 * Catalog synchronisation (task 5.3). Full sync: upsert everything, then close stores and
 * deactivate machines that are no longer returned. Delta sync: upsert stores changed since the
 * last cursor and their machines. Every change publishes a `catalog.*` event via the outbox.
 */
export async function syncCatalog(
  source: CatalogSource,
  writer: CatalogWriter,
  repo: IngestRepository,
  mode: "full" | "delta",
  now: Date,
): Promise<SyncResult> {
  const since = mode === "delta" ? await repo.getCursor("catalog") : null;
  if (mode === "delta" && !since) return syncCatalog(source, writer, repo, "full", now);

  const stores = await source.stores(since ?? undefined);
  let machines;
  if (mode === "full") {
    const active = await writer.activeStoreCount();
    if (active > 0 && stores.length < active * MIN_FULL_SYNC_SHARE) {
      throw new SuspiciousSyncError(
        `Full sync returned ${stores.length} stores but ${active} are active; refusing to close stores`,
      );
    }
    machines = await source.machines();
  } else {
    machines = (await Promise.all(stores.map((s) => source.machines(s.externalId)))).flat();
  }

  const changedStores = await writer.upsertStores(stores);
  const changedMachines = await writer.upsertMachines(machines);
  let closedStores: string[] = [];
  if (mode === "full") {
    closedStores = await writer.closeMissingStores(stores.map((s) => s.externalId));
    await writer.deactivateMissingMachines(machines.map((m) => m.externalId));
  }
  await repo.setCursor("catalog", now);
  return {
    mode,
    stores: stores.length,
    changedStores: changedStores.length,
    changedMachines: changedMachines.length,
    closedStores: closedStores.length,
  };
}

/**
 * Pulls telemetry since the last cursor, maps upstream machine ids to internal ids and publishes
 * `telemetry.sample` events. Unknown machines are dropped until the next catalog sync.
 */
export async function pullTelemetry(
  source: CatalogSource,
  writer: CatalogWriter,
  repo: IngestRepository,
  now: Date,
  maxLookbackMs = 15 * 60_000,
): Promise<number> {
  if (!source.telemetry) return 0;
  const cursor = await repo.getCursor("telemetry");
  const since = new Date(Math.max(cursor?.getTime() ?? 0, now.getTime() - maxLookbackMs));
  const samples = await source.telemetry(since);
  const ids = await writer.machineIdsByExternal([...new Set(samples.map((s) => s.machineExternalId))]);
  const events = samples.flatMap((s) => {
    const machineId = ids.get(s.machineExternalId);
    if (!machineId) return [];
    return [
      {
        machineId,
        at: s.at.toISOString(),
        ...(s.fillPct !== undefined ? { fillPct: s.fillPct } : {}),
        ...(s.full !== undefined ? { full: s.full } : {}),
        ...(s.error !== undefined ? { error: s.error } : {}),
        ...(s.emptied ? { emptied: true } : {}),
      },
    ];
  });
  await repo.publishTelemetry(events);
  const latest = samples.reduce((max, s) => Math.max(max, s.at.getTime()), since.getTime());
  await repo.setCursor("telemetry", new Date(Math.max(latest, now.getTime())));
  return events.length;
}
