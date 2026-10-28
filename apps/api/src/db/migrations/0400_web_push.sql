-- Web Push for the PWA client (change switch-client-to-pwa, design P6).

-- `token` keeps being the unique key; for web it is the subscription endpoint URL.
alter table push_tokens drop constraint if exists push_tokens_platform_check;
alter table push_tokens
  add constraint push_tokens_platform_check check (platform in ('ios', 'android', 'web'));

-- The full PushSubscription (endpoint, expirationTime, keys.p256dh, keys.auth); web tokens only.
alter table push_tokens add column subscription jsonb;
alter table push_tokens
  add constraint push_tokens_web_subscription_check check (platform <> 'web' or subscription is not null);
