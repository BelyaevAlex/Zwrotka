-- reports / rewards / prediction additions (tasks 8.4, 9.2, 9.3, 10.3).

-- ---------------------------------------------------------------- reports
-- Snapshot of "Anonimowe zgłoszenia" at submission time: the report is never attributed publicly,
-- even if the user later turns the setting off.
alter table reports add column if not exists anonymous boolean not null default false;
create index if not exists reports_photo_pending_idx on reports (at) where photo_status = 'pending';
create index if not exists reports_raw_location_idx on reports (at) where location_raw is not null;

-- ---------------------------------------------------------------- rewards
-- Last level announced per user; used to detect level-ups exactly once.
create table if not exists user_levels (
  user_id    uuid primary key references users (id) on delete cascade,
  level      text not null,
  rank       integer not null,
  updated_at timestamptz not null default now()
);

-- Pool of Żabka-issued coupon codes (fallback fulfilment when Żappka is unavailable, A5).
create table if not exists reward_coupons (
  code         text primary key,
  reward_id    text not null references rewards (id),
  assigned_at  timestamptz
);
create index if not exists reward_coupons_free_idx on reward_coupons (reward_id) where assigned_at is null;

-- Balance returned with the original redemption, replayed on idempotent retries.
alter table redemptions add column if not exists balance_after integer;

create index if not exists points_ledger_month_idx on points_ledger (created_at) where status = 'confirmed';
create index if not exists points_ledger_pending_idx on points_ledger (created_at) where status = 'pending';

insert into rewards (id, title, cost, partner) values
  ('kawa-zabka', 'Kawa w Żabce', 1000, 'Żabka'),
  ('hotdog-zabka', 'Hot-dog w Żabce', 1200, 'Żabka'),
  ('bilet-mpk-20', 'Bilet MPK 20 min', 1500, 'MPK'),
  ('kupon-zabka-10', 'Kupon 10 zł do Żabki', 2500, 'Żabka')
on conflict (id) do nothing;

-- ---------------------------------------------------------------- prediction
create index if not exists prediction_outcomes_resolved_idx on prediction_outcomes (resolved_at)
  where outcome is not null;
