import { z } from "zod";

const ConfigSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().default("postgres://bottlemap:bottlemap@localhost:5443/bottlemap"),
  REDIS_URL: z.string().default("redis://localhost:6380"),
  /** Secret for HS256 session tokens. */
  SESSION_SECRET: z.string().min(32).default("dev-only-session-secret-change-me-please-000"),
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
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return ConfigSchema.parse(env);
}
