import { assertMatchesContract } from "@bottlemap/contracts/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { migrate } from "../src/db/migrate";
import { signSession } from "../src/http/auth";
import { createCatalogModule } from "../src/modules/catalog";
import { readModelOf } from "../src/modules/catalog/read-model";
import { sqlCatalogWriter } from "../src/modules/catalog/writer";
import { fakeCatalogSource } from "../src/modules/ingest";
import { sqlIngestRepository } from "../src/modules/ingest/repository";
import { syncCatalog } from "../src/modules/ingest/sync";
import { createStatusModule } from "../src/modules/status";
import type { Runtime } from "../src/runtime";
import { hasInfra, infraRuntime } from "./helpers";

/** Catalog sync → Redis read model → read path → status fusion against real PostGIS/Timescale/Redis (CI). */
describe.skipIf(!hasInfra)("ingest, catalog and status (integration)", () => {
  let runtime: Runtime;
  const status = createStatusModule();

  beforeAll(async () => {
    runtime = await infraRuntime([createCatalogModule(), status]);
    await migrate(runtime.ctx.sql, () => {});
    const { sql } = runtime.ctx;
    await syncCatalog(
      fakeCatalogSource(),
      sqlCatalogWriter(sql),
      sqlIngestRepository(sql),
      "full",
      new Date(),
    );
    await readModelOf(runtime.ctx)!.rebuild();
  });
  afterAll(() => runtime?.close());

  it("serves nearby stores from Redis GEO and searches by street", async () => {
    const app = await buildApp(runtime, "read");
    const headers = { authorization: `Bearer ${await signSession(runtime.ctx.config.SESSION_SECRET, "it")}` };
    const near = await app.inject({ url: "/v1/stores/nearby?lat=51.7613&lng=19.4579&limit=5", headers });
    expect(near.statusCode).toBe(200);
    assertMatchesContract("/v1/stores/nearby", "get", 200, near.json());
    expect(near.json().items[0].address).toBe("Piotrkowska 112, Łódź");
    const search = await app.inject({ url: "/v1/stores?q=Piotrkowska&lat=51.7613&lng=19.4579", headers });
    expect(search.json().items[0].address).toBe("Piotrkowska 112, Łódź");
    // Without lat/lng there is no distance to sort by — the fallback must still be valid SQL
    // (a bare `0` in ORDER BY is read as an ordinal column position and fails).
    const noPosition = await app.inject({ url: "/v1/stores?q=Piotrkowska", headers });
    expect(noPosition.statusCode).toBe(200);
    assertMatchesContract("/v1/stores", "get", 200, noPosition.json());
    expect(noPosition.json().items.length).toBeGreaterThan(0);

    // Addresses are stored as "Gdańska 10" + city "Łódź", but people type a street prefix, a
    // comma, no diacritics, or the city first. Every spelling has to reach the same store.
    for (const q of [
      "Gdańska 10",
      "ul. Gdańska 10",
      "Gdańska 10, Łódź",
      "Gdanska 10",
      "ul. Gdanska 10, Lodz",
    ]) {
      const res = await app.inject({ url: `/v1/stores?q=${encodeURIComponent(q)}`, headers });
      expect(res.statusCode, q).toBe(200);
      expect(
        res.json().items.map((s: { address: string }) => s.address),
        q,
      ).toContain("Gdańska 10, Łódź");
    }
    // A query that is nothing but a street prefix has no words to match on.
    expect((await app.inject({ url: "/v1/stores?q=ul.", headers })).json().items).toEqual([]);
    const tile = await app.inject("/tiles/stores/14/9077/5429.mvt");
    expect(tile.statusCode).toBe(200);
    expect(tile.rawPayload.length).toBeGreaterThan(0);
    await app.close();
  });

  it("recomputes status, records status_events and enqueues status.changed", async () => {
    const { sql } = runtime.ctx;
    const [machine] = await sql<{ id: string }[]>`
      select m.id from machines m join stores s on s.id = m.store_id where s.address = 'Piotrkowska 112'`;
    const engine = status.engine();
    for (let i = 0; i < 3; i++) {
      await engine.onReport({
        reportId: `00000000-0000-4000-8000-00000000000${i}`,
        userId: "u",
        machineId: machine!.id,
        kind: "BROKEN",
        at: new Date().toISOString(),
      });
    }
    expect((await runtime.ctx.services.status!.get(machine!.id))!.status).toBe("BROKEN");
    const [events] = await sql<{ n: number }[]>`
      select count(*)::int as n from outbox where type = 'status.changed' and payload->>'machineId' = ${machine!.id}`;
    expect(events!.n).toBeGreaterThan(0);
    const app = await buildApp(runtime, "read");
    const headers = { authorization: `Bearer ${await signSession(runtime.ctx.config.SESSION_SECRET, "it")}` };
    const history = await app.inject({ url: `/v1/machines/${machine!.id}/history`, headers });
    expect(history.statusCode).toBe(200);
    assertMatchesContract("/v1/machines/{machineId}/history", "get", 200, history.json());
    await app.close();
  });
});
