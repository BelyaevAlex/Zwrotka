-- public-api and notifications (tasks 11, 12).

-- Webhook deliveries are created once per (subscription, source event) so redelivered events
-- do not duplicate them.
alter table webhook_deliveries add column source_event_id text;
create unique index webhook_deliveries_source_uq on webhook_deliveries (webhook_id, source_event_id);
create index webhook_deliveries_webhook_created_idx on webhook_deliveries (webhook_id, created_at desc);

-- Fan-out lookup of active subscriptions by event name.
create index webhooks_events_gin on webhooks using gin (events) where deleted_at is null;

create index api_keys_owner_idx on api_keys (owner_user_id);
create index webhooks_owner_idx on webhooks (owner_user_id);

-- Cooldown lookup across notification kinds for one machine.
create index notifications_sent_machine_idx on notifications_sent (machine_id, user_id, sent_at desc);
create index push_tokens_user_idx on push_tokens (user_id);
