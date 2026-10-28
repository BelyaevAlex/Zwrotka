import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * API key format: `bm_<10 hex prefix>_<secret>`. The prefix (`bm_xxxxxxxxxx`) is stored in
 * clear text for lookup and display; only the sha256 of the whole key is stored (spec: public-api
 * "API keys and tiers").
 */
const PREFIX_LENGTH = 13; // "bm_" + 10 hex chars

export interface GeneratedKey {
  key: string;
  prefix: string;
  hash: string;
}

export const hashKey = (key: string): string => createHash("sha256").update(key).digest("hex");

export function generateKey(): GeneratedKey {
  const prefix = `bm_${randomBytes(5).toString("hex")}`;
  const key = `${prefix}_${randomBytes(24).toString("base64url")}`;
  return { key, prefix, hash: hashKey(key) };
}

/** Returns the lookup prefix of a well-formed key, or null. */
export function prefixOf(key: string): string | null {
  if (!/^bm_[0-9a-f]{10}_[A-Za-z0-9_-]{16,}$/.test(key)) return null;
  return key.slice(0, PREFIX_LENGTH);
}

/** Constant-time comparison of a presented key against a stored hash. */
export function keyMatches(key: string, storedHash: string): boolean {
  const a = Buffer.from(hashKey(key), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export const generateWebhookSecret = (): string => `whsec_${randomBytes(32).toString("base64url")}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string): boolean => UUID.test(s);
