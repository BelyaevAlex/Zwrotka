import { isOpen24h } from "@bottlemap/domain";
import type { Sql } from "../../db";
import { enqueue } from "../../events/outbox";
import type { CatalogSource, MachineInput, StoreInput } from "./types";

/**
 * Write side of the catalog, used by the ingest sync job. Every change is written together with
 * its `catalog.*` outbox event in one transaction.
 */
export interface CatalogWriter {
  /** Inserts or updates stores (reactivating them); returns ids of stores that actually changed. */
  upsertStores(stores: StoreInput[]): Promise<string[]>;
  /** Returns ids of machines that actually changed. Machines of unknown stores are skipped. */
  upsertMachines(machines: MachineInput[]): Promise<string[]>;
  /** Marks active stores of `source` not in `seenExternalIds` inactive; returns their ids. */
  closeMissingStores(seenExternalIds: string[], source?: CatalogSource): Promise<string[]>;
  /** Deactivates machines of `source` stores not in `seenExternalIds`; returns their ids. */
  deactivateMissingMachines(seenExternalIds: string[], source?: CatalogSource): Promise<string[]>;
  activeStoreCount(source?: CatalogSource): Promise<number>;
  /** Upstream machine id → internal machine id. */
  machineIdsByExternal(externalIds: string[]): Promise<Map<string, string>>;
}

export function sqlCatalogWriter(sql: Sql): CatalogWriter {
  return {
    async upsertStores(stores) {
      const changed: string[] = [];
      for (let i = 0; i < stores.length; i += 500) {
        const batch = stores.slice(i, i + 500);
        await sql.begin(async (tx) => {
          for (const s of batch) {
            const hoursKnown = s.hoursKnown ?? true;
            const rows = await tx<{ id: string }[]>`
              insert into stores (external_id, name, address, city, district, location, opening_hours, open_24h,
                                  source, chain, hours_known)
              values (${s.externalId}, ${s.name}, ${s.address}, ${s.city}, ${s.district},
                ST_SetSRID(ST_MakePoint(${s.location.lng}, ${s.location.lat}), 4326)::geography,
                ${tx.json(s.openingHours as never)}, ${hoursKnown && isOpen24h(s.openingHours)},
                ${s.source ?? "zabka"}, ${s.chain ?? null}, ${hoursKnown})
              on conflict (external_id) do update set
                name = excluded.name, address = excluded.address, city = excluded.city,
                district = excluded.district, location = excluded.location,
                opening_hours = excluded.opening_hours, open_24h = excluded.open_24h,
                source = excluded.source, chain = excluded.chain, hours_known = excluded.hours_known,
                active = true, updated_at = now()
              where (stores.name, stores.address, stores.city, stores.district, stores.opening_hours,
                     stores.open_24h, stores.source, stores.chain, stores.hours_known, stores.active,
                     ST_AsText(stores.location::geometry))
                is distinct from
                    (excluded.name, excluded.address, excluded.city, excluded.district, excluded.opening_hours,
                     excluded.open_24h, excluded.source, excluded.chain, excluded.hours_known, true,
                     ST_AsText(excluded.location::geometry))
              returning id`;
            for (const r of rows) {
              changed.push(r.id);
              await enqueue(tx, "catalog.store_upserted", { storeId: r.id });
            }
          }
        });
      }
      return changed;
    },

    async upsertMachines(machines) {
      const changed: string[] = [];
      for (let i = 0; i < machines.length; i += 500) {
        const batch = machines.slice(i, i + 500);
        await sql.begin(async (tx) => {
          for (const m of batch) {
            const rows = await tx<{ id: string; storeId: string }[]>`
              insert into machines (store_id, external_id, accepts)
              select s.id, ${m.externalId}, ${m.accepts}::text[] from stores s where s.external_id = ${m.storeExternalId}
              on conflict (external_id) do update set
                store_id = excluded.store_id, accepts = excluded.accepts, active = true, updated_at = now()
              where (machines.store_id, machines.accepts, machines.active)
                is distinct from (excluded.store_id, excluded.accepts, true)
              returning id, store_id`;
            for (const r of rows) {
              changed.push(r.id);
              await enqueue(tx, "catalog.machine_upserted", { machineId: r.id, storeId: r.storeId });
            }
          }
        });
      }
      return changed;
    },

    async closeMissingStores(seenExternalIds, source = "zabka") {
      return sql.begin(async (tx) => {
        const rows = await tx<{ id: string }[]>`
          update stores set active = false, updated_at = now()
          where active and source = ${source} and not (external_id = any(${seenExternalIds}::text[]))
          returning id`;
        if (rows.length > 0) {
          await tx`update machines set active = false, updated_at = now()
                   where active and store_id in ${tx(rows.map((r) => r.id))}`;
        }
        for (const r of rows) await enqueue(tx, "catalog.store_closed", { storeId: r.id });
        return rows.map((r) => r.id);
      });
    },

    async deactivateMissingMachines(seenExternalIds, source = "zabka") {
      return sql.begin(async (tx) => {
        const rows = await tx<{ id: string; storeId: string }[]>`
          update machines set active = false, updated_at = now()
          where active and external_id is not null and not (external_id = any(${seenExternalIds}::text[]))
            and store_id in (select id from stores where source = ${source})
          returning id, store_id`;
        for (const storeId of new Set(rows.map((r) => r.storeId))) {
          await enqueue(tx, "catalog.store_upserted", { storeId });
        }
        return rows.map((r) => r.id);
      });
    },

    async activeStoreCount(source = "zabka") {
      const [row] = await sql<{ n: number }[]>`
        select count(*)::int as n from stores where active and source = ${source}`;
      return row?.n ?? 0;
    },

    async machineIdsByExternal(externalIds) {
      if (externalIds.length === 0) return new Map();
      const rows = await sql<{ id: string; externalId: string }[]>`
        select id, external_id from machines where external_id = any(${externalIds}::text[])`;
      return new Map(rows.map((r) => [r.externalId, r.id]));
    },
  };
}
