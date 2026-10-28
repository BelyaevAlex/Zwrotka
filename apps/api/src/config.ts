import { z } from "zod";

/** Placeholder so tests and `pnpm dev` need no setup; rejected when NODE_ENV=production. */
const DEV_SESSION_SECRET = "dev-only-session-secret-change-me-please-000";

const ConfigSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().default("postgres://bottlemap:bottlemap@localhost:5443/bottlemap"),
  REDIS_URL: z.string().default("redis://localhost:6380"),
  /** Secret for HS256 session tokens. */
  SESSION_SECRET: z.string().min(32).default(DEV_SESSION_SECRET),
  ZABKA_ADAPTER: z.enum(["fake", "http"]).default("fake"),
  ZABKA_BASE_URL: z.string().optional(),
  ZABKA_CLIENT_ID: z.string().optional(),
  ZABKA_CLIENT_SECRET: z.string().optional(),
  /** Simulated telemetry events per minute in the fake adapter (0 disables telemetry). */
  FAKE_TELEMETRY_PER_MIN: z.coerce.number().default(60),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("eu-central-1"),
  S3_BUCKET: z.string().default("bottlemap-local"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  PUBLIC_BASE_URL: z.string().default("http://localhost:3000"),
  STATUS_FEED_TTL_S: z.coerce.number().int().min(15).max(30).default(20),
  /** When set, requests must carry `x-bottlemap-edge: <secret>` (added by the Cloudflare Worker). */
  EDGE_SHARED_SECRET: z.string().optional(),
  SENTRY_DSN: z.string().optional(),
  /** Expo push access token (optional; required when enhanced push security is enabled). */
  EXPO_ACCESS_TOKEN: z.string().optional(),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
  /** JSON object: field name → true if it may be redistributed through the public API (assumption A6). */
  REDISTRIBUTION_POLICY: z.string().default('{"fillPct":false}'),
  /** Forward breakdowns to Żabka (assumption A7). */
  PARTNER_FORWARDING: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  PARTNER_WEBHOOK_URL: z.string().optional(),
  PARTNER_WEBHOOK_SECRET: z.string().optional(),
  /** Origins of the web app (comma-separated); only these get credentialed CORS (cookie session). */
  APP_ORIGINS: z
    .string()
    .default("http://localhost:5174,http://localhost:5173")
    .transform((v) =>
      v
        .split(",")
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  /** Domain attribute of the session cookies, e.g. `.bottlemap.pl` (host-only when unset). */
  COOKIE_DOMAIN: z.string().optional(),
  /** VAPID keys for Web Push; without them web push subscriptions are skipped. */
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default("mailto:pomoc@bottlemap.pl"),
  /** Cloudflare Turnstile secret; when unset the bot check on reports is skipped. */
  TURNSTILE_SECRET_KEY: z.string().optional(),
  /**
   * Source of address → coordinates lookups. "prg" reads the state address register loaded
   * into Postgres by infra/prg/import.sh; "fake" serves a few sample addresses so the app
   * works before that import has been run.
   */
  GEOCODER: z.enum(["prg", "fake"]).default("prg"),
  /**
   * OAuth client id from Google Cloud Console. An ID token is only trustworthy if its `aud`
   * matches this, so sign-in with Google is disabled while it is unset rather than accepting
   * tokens issued for some other site. The web client needs the same value as
   * VITE_GOOGLE_CLIENT_ID; it is public, not a secret.
   */
  GOOGLE_CLIENT_ID: z.string().optional(),
  /**
   * JSON array of VoucherLayout objects describing how an operator's numeric voucher code is
   * laid out (design V2). Empty by default: no operator publishes its format, so a layout is
   * added only once a real bon has been read. A layout whose values turn out implausible is
   * ignored, so a wrong entry cannot invent an amount or a date.
   */
  VOUCHER_LAYOUTS: z.string().default("[]"),
  /** Assumed validity when neither the barcode nor the printed text carries a date. */
  VOUCHER_DEFAULT_VALIDITY_DAYS: z.coerce.number().int().min(1).max(730).default(90),
  /** How many days before expiry a voucher is flagged as expiring soon. */
  VOUCHER_EXPIRING_SOON_DAYS: z.coerce.number().int().min(1).max(90).default(7),
});

/** The dev placeholders above are convenient locally and a vulnerability in production. */
const Config = ConfigSchema.superRefine((config, ctx) => {
  if (config.NODE_ENV !== "production") return;
  if (config.SESSION_SECRET === DEV_SESSION_SECRET) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["SESSION_SECRET"],
      message: "must be set to a real secret in production (e.g. openssl rand -hex 32)",
    });
  }
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return Config.parse(env);
}
