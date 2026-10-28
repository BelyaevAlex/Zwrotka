import type { LatLng } from "@bottlemap/domain";
import type { Sql } from "../../db";
import type { PushPlatform, WebPushSubscription } from "./push";

export interface NotificationPrefs {
  favouriteBroken: boolean;
  nearbyFull: boolean;
  returnReminder: boolean;
}

export const DEFAULT_PREFS: NotificationPrefs = {
  favouriteBroken: true,
  nearbyFull: true,
  returnReminder: false,
};

export type NotificationKind = "favourite_broken" | "nearby_full" | "level_up";

export interface PushTokenRow {
  userId: string;
  token: string;
  platform: PushPlatform;
  subscription: WebPushSubscription | null;
}

/** All SQL of the notifications module. Tests use an in-memory implementation. */
export interface NotificationsRepo {
  /** False when the store does not exist. */
  addFavourite(userId: string, storeId: string): Promise<boolean>;
  removeFavourite(userId: string, storeId: string): Promise<void>;
  listFavouriteStoreIds(userId: string): Promise<string[]>;
  getPrefs(userId: string): Promise<NotificationPrefs>;
  setPrefs(userId: string, prefs: NotificationPrefs): Promise<NotificationPrefs>;
  /** For web, `token` is the subscription endpoint and `subscription` the full PushSubscription. */
  upsertPushToken(
    userId: string,
    token: string,
    platform: PushPlatform,
    subscription?: WebPushSubscription,
  ): Promise<void>;
  setLocation(userId: string, location: LatLng, at: Date): Promise<void>;
  /** Withdraws location consent: deletes the stored location. */
  clearLocation(userId: string): Promise<void>;

  /** Users who favourited the store and have "Awaria w ulubionych" on. */
  favouriteRecipients(storeId: string): Promise<string[]>;
  /** Users with "Pełny automat w pobliżu" on whose location (updated since `since`) is within `radiusM`. */
  nearbyRecipients(at: LatLng, radiusM: number, since: Date): Promise<string[]>;
  /** Last notification about this machine per user, of any kind. */
  lastSent(userIds: string[], machineId: string): Promise<Map<string, Date>>;
  /**
   * Records a send for each user unless one was recorded for this machine after `cooldownSince`.
   * Returns the users that were claimed (atomic, so concurrent runners cannot double-send).
   */
  claimSend(
    userIds: string[],
    machineId: string,
    kind: NotificationKind,
    now: Date,
    cooldownSince: Date,
  ): Promise<string[]>;
  tokensFor(userIds: string[]): Promise<PushTokenRow[]>;
  deleteTokens(tokens: string[]): Promise<void>;
  /** Deletes locations not refreshed since `before` (data minimisation). */
  pruneLocations(before: Date): Promise<number>;
}

export function createNotificationsRepo(sql: Sql): NotificationsRepo {
  return {
    async addFavourite(userId, storeId) {
      const rows = await sql`
        insert into favourites (user_id, store_id)
        select ${userId}, s.id from stores s where s.id::text = ${storeId}
        on conflict do nothing
        returning store_id`;
      if (rows.length > 0) return true;
      const [exists] = await sql`select 1 from stores where id::text = ${storeId}`;
      return Boolean(exists);
    },
    async removeFavourite(userId, storeId) {
      await sql`delete from favourites where user_id = ${userId} and store_id::text = ${storeId}`;
    },
    async listFavouriteStoreIds(userId) {
      const rows = await sql<{ storeId: string }[]>`
        select store_id from favourites where user_id = ${userId} order by created_at`;
      return rows.map((r) => r.storeId);
    },
    async getPrefs(userId) {
      const [row] = await sql<NotificationPrefs[]>`
        select favourite_broken, nearby_full, return_reminder
        from notification_prefs where user_id = ${userId}`;
      return row ?? DEFAULT_PREFS;
    },
    async setPrefs(userId, p) {
      const [row] = await sql<NotificationPrefs[]>`
        insert into notification_prefs (user_id, favourite_broken, nearby_full, return_reminder)
        values (${userId}, ${p.favouriteBroken}, ${p.nearbyFull}, ${p.returnReminder})
        on conflict (user_id) do update set
          favourite_broken = excluded.favourite_broken,
          nearby_full = excluded.nearby_full,
          return_reminder = excluded.return_reminder
        returning favourite_broken, nearby_full, return_reminder`;
      return row!;
    },
    async upsertPushToken(userId, token, platform, subscription) {
      const sub = subscription ? sql.json(subscription as never) : null;
      await sql`
        insert into push_tokens (token, user_id, platform, subscription)
        values (${token}, ${userId}, ${platform}, ${sub})
        on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform,
          subscription = excluded.subscription, created_at = now()`;
    },
    async setLocation(userId, l, at) {
      await sql`
        insert into user_locations (user_id, location, updated_at)
        values (${userId}, ST_SetSRID(ST_MakePoint(${l.lng}, ${l.lat}), 4326)::geography, ${at})
        on conflict (user_id) do update set location = excluded.location, updated_at = excluded.updated_at`;
    },
    async clearLocation(userId) {
      await sql`delete from user_locations where user_id = ${userId}`;
    },

    async favouriteRecipients(storeId) {
      const rows = await sql<{ userId: string }[]>`
        select f.user_id from favourites f
        left join notification_prefs p on p.user_id = f.user_id
        where f.store_id::text = ${storeId} and coalesce(p.favourite_broken, true)`;
      return rows.map((r) => r.userId);
    },
    async nearbyRecipients(at, radiusM, since) {
      const rows = await sql<{ userId: string }[]>`
        select l.user_id from user_locations l
        left join notification_prefs p on p.user_id = l.user_id
        where coalesce(p.nearby_full, true)
          and l.updated_at >= ${since}
          and ST_DWithin(l.location, ST_SetSRID(ST_MakePoint(${at.lng}, ${at.lat}), 4326)::geography, ${radiusM})`;
      return rows.map((r) => r.userId);
    },
    async lastSent(userIds, machineId) {
      if (userIds.length === 0) return new Map();
      const rows = await sql<{ userId: string; sentAt: Date }[]>`
        select user_id, max(sent_at) as sent_at from notifications_sent
        where machine_id::text = ${machineId} and user_id in ${sql(userIds)}
        group by user_id`;
      return new Map(rows.map((r) => [r.userId, r.sentAt]));
    },
    async claimSend(userIds, machineId, kind, now, cooldownSince) {
      if (userIds.length === 0) return [];
      const rows = await sql<{ userId: string }[]>`
        insert into notifications_sent (user_id, machine_id, kind, sent_at)
        select u, ${machineId}::uuid, ${kind}, ${now} from unnest(${userIds}::uuid[]) as u
        where not exists (
          select 1 from notifications_sent s
          where s.user_id = u and s.machine_id = ${machineId}::uuid and s.sent_at > ${cooldownSince}
        )
        on conflict (user_id, machine_id, kind) do update set sent_at = excluded.sent_at
          where notifications_sent.sent_at <= ${cooldownSince}
        returning user_id`;
      return rows.map((r) => r.userId);
    },
    async tokensFor(userIds) {
      if (userIds.length === 0) return [];
      return sql<PushTokenRow[]>`
        select user_id, token, platform, subscription from push_tokens where user_id in ${sql(userIds)}`;
    },
    async deleteTokens(tokens) {
      if (tokens.length === 0) return;
      await sql`delete from push_tokens where token in ${sql(tokens)}`;
    },
    async pruneLocations(before) {
      const rows = await sql`delete from user_locations where updated_at < ${before} returning user_id`;
      return rows.length;
    },
  };
}
