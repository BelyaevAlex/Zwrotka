-- Core schema (task 4.2). Each module owns the tables listed under its heading.

create extension if not exists postgis;
create extension if not exists timescaledb;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------- catalog
create table stores (
  id            uuid primary key default gen_random_uuid(),
  external_id   text not null unique,
  name          text not null,
  address       text not null,
  city          text not null,
  district      text,
  location      geography(Point, 4326) not null,
  opening_hours jsonb not null,           -- OpeningHours: 7 arrays of {open, close}, Monday first
  open_24h      boolean not null default false,
  active        boolean not null default true,
  updated_at    timestamptz not null default now()
);
create index stores_location_gix on stores using gist (location);
create index stores_address_trgm on stores using gin ((address || ' ' || city) gin_trgm_ops);
create index stores_district_idx on stores (district);

create table machines (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references stores (id),
  external_id text unique,
  accepts     text[] not null,             -- ContainerType[]
  active      boolean not null default true,
  updated_at  timestamptz not null default now()
);
create index machines_store_idx on machines (store_id);

-- ---------------------------------------------------------------- users (auth, me)
create table users (
  id                 uuid primary key default gen_random_uuid(),
  device_id          text unique,
  display_name       text,
  district           text,
  anonymous_reports  boolean not null default false,
  zappka_linked      boolean not null default false,
  created_at         timestamptz not null default now(),
  deleted_at         timestamptz
);

-- ---------------------------------------------------------------- reports
create table user_trust (
  user_id    uuid primary key references users (id) on delete cascade,
  alpha      double precision not null default 2,
  beta       double precision not null default 3,
  updated_at timestamptz not null default now()
);

create table reports (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references users (id) on delete set null,
  machine_id       uuid not null references machines (id),
  kind             text not null check (kind in ('WORKING', 'FULL', 'BROKEN', 'QUEUE')),
  at               timestamptz not null default now(),
  location_raw     geography(Point, 4326),  -- cleared once validated (GDPR)
  location_coarse  geography(Point, 4326),  -- ~100 m
  accuracy_m       double precision not null,
  distance_m       double precision,
  proximity        double precision not null default 1,
  trust_at_report  double precision not null,
  photo_key        text,
  photo_status     text check (photo_status in ('pending', 'approved', 'rejected')),
  comment          text,
  verdict          text check (verdict in ('confirmed', 'contradicted', 'inconclusive')),
  judged_at        timestamptz
);
create index reports_machine_at_idx on reports (machine_id, at desc);
create index reports_user_at_idx on reports (user_id, at desc);
create index reports_unjudged_idx on reports (at) where verdict is null;

-- ---------------------------------------------------------------- status (time series)
create table status_events (
  machine_id  uuid not null,
  at          timestamptz not null,
  status      text not null check (status in ('WORKING', 'FULL', 'BROKEN', 'UNKNOWN')),
  confidence  double precision not null,
  queue       boolean not null default false,
  changed     boolean not null default false  -- true when status differs from the previous sample
);
select create_hypertable('status_events', 'at', chunk_time_interval => interval '1 day');
create index status_events_machine_at_idx on status_events (machine_id, at desc);
select add_retention_policy('status_events', interval '90 days');

create table telemetry_samples (
  machine_id  uuid not null,
  at          timestamptz not null,
  fill_pct    double precision,
  full_flag   boolean,
  error       boolean,
  emptied     boolean
);
select create_hypertable('telemetry_samples', 'at', chunk_time_interval => interval '1 day');
create index telemetry_machine_at_idx on telemetry_samples (machine_id, at desc);
select add_retention_policy('telemetry_samples', interval '90 days');

-- Hourly status share for the 24 h chart (spec: machine-status "24-hour status history").
create materialized view status_hourly
with (timescaledb.continuous) as
select
  machine_id,
  time_bucket(interval '1 hour', at) as bucket,
  count(*) filter (where status = 'WORKING') as n_working,
  count(*) filter (where status = 'FULL')    as n_full,
  count(*) filter (where status = 'BROKEN')  as n_broken,
  count(*) filter (where status = 'UNKNOWN') as n_unknown
from status_events
group by machine_id, time_bucket(interval '1 hour', at)
with no data;
select add_continuous_aggregate_policy('status_hourly',
  start_offset => interval '3 days', end_offset => interval '1 minute', schedule_interval => interval '1 minute');

-- ---------------------------------------------------------------- prediction
create table prediction_outcomes (
  id            bigserial primary key,
  machine_id    uuid not null,
  predicted_at  timestamptz not null,
  horizon_min   integer not null,
  kind          text not null check (kind in ('emptied', 'available')),
  probability   double precision not null,
  outcome       boolean,
  resolved_at   timestamptz
);
create index prediction_outcomes_unresolved_idx on prediction_outcomes (predicted_at) where outcome is null;

-- ---------------------------------------------------------------- rewards
create table points_ledger (
  id               bigserial primary key,
  user_id          uuid references users (id) on delete set null,
  delta            integer not null,
  reason           text not null,             -- report | redemption | adjustment
  source_event_id  text not null unique,      -- idempotency
  status           text not null check (status in ('pending', 'confirmed', 'reversed')),
  district         text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index points_ledger_user_idx on points_ledger (user_id);

create table rewards (
  id       text primary key,
  title    text not null,
  cost     integer not null check (cost > 0),
  partner  text not null,
  active   boolean not null default true
);

create table redemptions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references users (id) on delete set null,
  reward_id        text not null references rewards (id),
  idempotency_key  text not null,
  ledger_entry_id  bigint not null references points_ledger (id),
  fulfilment       jsonb not null,
  created_at       timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

-- ---------------------------------------------------------------- notifications
create table favourites (
  user_id    uuid not null references users (id) on delete cascade,
  store_id   uuid not null references stores (id),
  created_at timestamptz not null default now(),
  primary key (user_id, store_id)
);
create index favourites_store_idx on favourites (store_id);

create table notification_prefs (
  user_id          uuid primary key references users (id) on delete cascade,
  favourite_broken boolean not null default true,
  nearby_full      boolean not null default true,
  return_reminder  boolean not null default false
);

create table push_tokens (
  token      text primary key,
  user_id    uuid not null references users (id) on delete cascade,
  platform   text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now()
);

create table user_locations (
  user_id    uuid primary key references users (id) on delete cascade,
  location   geography(Point, 4326) not null,  -- coarsened, consented
  updated_at timestamptz not null default now()
);
create index user_locations_gix on user_locations using gist (location);

create table notifications_sent (
  user_id    uuid not null references users (id) on delete cascade,
  machine_id uuid not null,
  kind       text not null,
  sent_at    timestamptz not null default now(),
  primary key (user_id, machine_id, kind)
);

-- ---------------------------------------------------------------- public-api
create table api_keys (
  id             uuid primary key default gen_random_uuid(),
  owner_user_id  uuid references users (id) on delete cascade,
  name           text not null,
  prefix         text not null unique,
  hash           text not null,               -- sha256 of the secret
  tier           text not null default 'free' check (tier in ('free', 'partner')),
  created_at     timestamptz not null default now(),
  revoked_at     timestamptz
);

create table webhooks (
  id             uuid primary key default gen_random_uuid(),
  owner_user_id  uuid references users (id) on delete cascade,
  url            text not null,
  events         text[] not null,
  secret         text not null,
  created_at     timestamptz not null default now(),
  deleted_at     timestamptz
);

create table webhook_deliveries (
  id               uuid primary key default gen_random_uuid(),
  webhook_id       uuid not null references webhooks (id) on delete cascade,
  event            text not null,
  payload          jsonb not null,
  attempt          integer not null default 0,
  status           text not null default 'pending' check (status in ('pending', 'delivered', 'failed', 'dead')),
  response_status  integer,
  next_attempt_at  timestamptz,
  created_at       timestamptz not null default now()
);
create index webhook_deliveries_due_idx on webhook_deliveries (next_attempt_at) where status in ('pending', 'failed');

-- ---------------------------------------------------------------- events (transactional outbox)
create table outbox (
  id            bigserial primary key,
  type          text not null,
  payload       jsonb not null,
  created_at    timestamptz not null default now(),
  published_at  timestamptz
);
create index outbox_unpublished_idx on outbox (id) where published_at is null;
