import type { Sql } from "../../db";

export interface UserRow {
  id: string;
  displayName: string | null;
  district: string | null;
  anonymousReports: boolean;
  zappkaLinked: boolean;
  googleLinked: boolean;
  email: string | null;
  createdAt: Date;
}

export interface ProfileUpdate {
  displayName?: string | null;
  district?: string | null;
  anonymousReports?: boolean;
}

/** All SQL of the account module. Tests use an in-memory implementation. */
export interface AccountRepo {
  /** Null for unknown or deleted users. */
  getUser(userId: string): Promise<UserRow | null>;
  updateUser(userId: string, update: ProfileUpdate): Promise<UserRow | null>;
  /** GDPR export: every piece of personal data we hold about the user. */
  exportUser(userId: string): Promise<Record<string, unknown>>;
  /**
   * GDPR erasure: deletes personal data, anonymises ledger/reports/redemptions (user_id → null,
   * raw locations and comments cleared) and marks the user deleted. Idempotent.
   */
  eraseUser(userId: string, at: Date): Promise<void>;
}

export function createAccountRepo(sql: Sql): AccountRepo {
  const userCols = sql`id, display_name, district, anonymous_reports, zappka_linked,
    google_sub is not null as google_linked, email, created_at`;
  const getUser = async (userId: string): Promise<UserRow | null> => {
    const [row] = await sql<UserRow[]>`
      select ${userCols} from users where id = ${userId} and deleted_at is null`;
    return row ?? null;
  };
  return {
    getUser,
    async updateUser(userId, u) {
      const fields: Record<string, unknown> = {};
      if (u.displayName !== undefined) fields.display_name = u.displayName;
      if (u.district !== undefined) fields.district = u.district;
      if (u.anonymousReports !== undefined) fields.anonymous_reports = u.anonymousReports;
      if (Object.keys(fields).length === 0) return getUser(userId);
      const [row] = await sql<UserRow[]>`
        update users set ${sql(fields)} where id = ${userId} and deleted_at is null
        returning ${userCols}`;
      return row ?? null;
    },
    async exportUser(userId) {
      const [profile] = await sql`
        select id, device_id, display_name, district, anonymous_reports, zappka_linked, created_at
        from users where id = ${userId} and deleted_at is null`;
      const [
        favourites,
        prefs,
        pushTokens,
        location,
        notificationsSent,
        reports,
        trust,
        ledger,
        redemptions,
        apiKeys,
        webhooks,
        vouchers,
      ] = await Promise.all([
        sql`select store_id, created_at from favourites where user_id = ${userId} order by created_at`,
        sql`select favourite_broken, nearby_full, return_reminder from notification_prefs
            where user_id = ${userId}`,
        sql`select token, platform, created_at from push_tokens where user_id = ${userId}`,
        sql`select ST_Y(location::geometry) as lat, ST_X(location::geometry) as lng, updated_at
            from user_locations where user_id = ${userId}`,
        sql`select machine_id, kind, sent_at from notifications_sent where user_id = ${userId}`,
        sql`select id, machine_id, kind, at, accuracy_m, distance_m, comment, photo_key, photo_status,
              verdict, judged_at,
              ST_Y(coalesce(location_raw, location_coarse)::geometry) as lat,
              ST_X(coalesce(location_raw, location_coarse)::geometry) as lng
            from reports where user_id = ${userId} order by at`,
        sql`select alpha, beta, updated_at from user_trust where user_id = ${userId}`,
        sql`select id, delta, reason, status, district, created_at from points_ledger
            where user_id = ${userId} order by id`,
        sql`select id, reward_id, fulfilment, created_at from redemptions where user_id = ${userId}`,
        sql`select id, name, prefix, tier, created_at, revoked_at from api_keys where owner_user_id = ${userId}`,
        sql`select id, url, events, created_at, deleted_at from webhooks where owner_user_id = ${userId}`,
        sql`select id, code, symbology, issuer, amount_grosze, amount_source, container_count,
              issued_at, expires_at, expires_at_source, store_id, machine_id, note, scanned_at,
              used_at, created_at
            from vouchers where user_id = ${userId} order by scanned_at`,
      ]);
      return {
        profile: profile ?? null,
        favourites: [...favourites],
        notificationPreferences: prefs[0] ?? null,
        pushTokens: [...pushTokens],
        location: location[0] ?? null,
        notificationsSent: [...notificationsSent],
        reports: [...reports],
        trust: trust[0] ?? null,
        pointsLedger: [...ledger],
        redemptions: [...redemptions],
        apiKeys: [...apiKeys],
        webhooks: [...webhooks],
        vouchers: [...vouchers],
      };
    },
    async eraseUser(userId, at) {
      await sql.begin(async (tx) => {
        await tx`delete from favourites where user_id = ${userId}`;
        await tx`delete from notification_prefs where user_id = ${userId}`;
        await tx`delete from push_tokens where user_id = ${userId}`;
        await tx`delete from user_locations where user_id = ${userId}`;
        await tx`delete from notifications_sent where user_id = ${userId}`;
        await tx`delete from user_trust where user_id = ${userId}`;
        // A voucher code is only useful to the person holding the bon, so it is deleted
        // outright rather than anonymised.
        await tx`delete from vouchers where user_id = ${userId}`;
        await tx`delete from api_keys where owner_user_id = ${userId}`;
        await tx`delete from webhooks where owner_user_id = ${userId}`;
        await tx`
          update reports set user_id = null, location_raw = null, comment = null
          where user_id = ${userId}`;
        await tx`update points_ledger set user_id = null where user_id = ${userId}`;
        await tx`update redemptions set user_id = null where user_id = ${userId}`;
        await tx`
          update users set device_id = null, display_name = null, district = null,
            anonymous_reports = false, zappka_linked = false, deleted_at = coalesce(deleted_at, ${at})
          where id = ${userId}`;
      });
    },
  };
}
