-- ingest / catalog / status (tasks 5.3, 6.1).

-- ingest: sync cursors ("catalog.full", "catalog.delta", "telemetry").
create table if not exists ingest_sync_state (
  name text primary key,
  at   timestamptz not null
);

-- catalog: active-store lookups for tiles and the read-model rebuild.
create index if not exists stores_active_location_gix on stores using gist (location) where active;
create index if not exists machines_active_store_idx on machines (store_id) where active;
