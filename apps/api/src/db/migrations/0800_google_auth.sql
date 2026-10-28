-- Sign-in with Google. A user can arrive anonymously (device_id) and sign in later, so both
-- identifiers live on the same row and either may be null — signing in links the Google account
-- to the anonymous one already in hand instead of starting a second account and losing its points.
alter table users
  add column if not exists google_sub      text,
  add column if not exists email           text,
  add column if not exists email_verified  boolean not null default false;

-- `sub` is the only Google field guaranteed stable and unique; email can be reassigned, so it is
-- stored for display only and deliberately not unique.
create unique index if not exists users_google_sub_key on users (google_sub) where google_sub is not null;
