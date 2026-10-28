-- Deposit vouchers scanned from a butelkomat receipt (change: scan-deposit-vouchers).

create table if not exists vouchers (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references users (id) on delete cascade,
  -- Exactly the characters the phone decoded; the barcode shown at the till is rendered from it.
  code              text not null,
  symbology         text not null,
  -- Which parser read the code: a layout id, 'gs1', or null when nothing could be read.
  parsed_by         text,
  issuer            text,
  serial            text,
  amount_grosze     integer check (amount_grosze is null or amount_grosze > 0),
  -- Provenance of amount_grosze / expires_at: barcode, text, manual or estimated.
  amount_source     text check (amount_source in ('barcode', 'text', 'manual', 'estimated')),
  container_count   integer check (container_count is null or container_count > 0),
  issued_at         timestamptz,
  -- The last instant the bon is valid, i.e. the end of its last local day.
  expires_at        timestamptz,
  expires_at_source text check (expires_at_source in ('barcode', 'text', 'manual', 'estimated')),
  store_id          uuid references stores (id) on delete set null,
  machine_id        uuid references machines (id) on delete set null,
  note              text,
  scanned_at        timestamptz not null default now(),
  used_at           timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- Scanning the same bon twice must not create a second voucher.
create unique index if not exists vouchers_user_code_uq on vouchers (user_id, code);
-- The list is ordered by expiry, and "expiring soon" only looks at unused vouchers.
create index if not exists vouchers_user_expiry_idx on vouchers (user_id, expires_at) where used_at is null;
create index if not exists vouchers_user_scanned_idx on vouchers (user_id, scanned_at desc);
