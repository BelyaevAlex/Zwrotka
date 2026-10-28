import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Config } from "../config";

/** httpOnly session cookie holding the same JWT as the bearer token (design P5). */
export const SESSION_COOKIE = "bm_session";
/** Readable double-submit CSRF cookie; its value must be echoed in `X-CSRF-Token`. */
export const CSRF_COOKIE = "bm_csrf";
export const CSRF_HEADER = "x-csrf-token";
/** Matches the 180-day session token lifetime. */
export const SESSION_MAX_AGE_S = 180 * 24 * 3600;

/** Parses a `Cookie` header. Malformed pairs are skipped; the first occurrence of a name wins. */
export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    if (!name || name in out) continue;
    let value = part.slice(eq + 1).trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) value = value.slice(1, -1);
    try {
      out[name] = decodeURIComponent(value);
    } catch {
      out[name] = value;
    }
  }
  return out;
}

export interface CookieOptions {
  httpOnly: boolean;
  secure: boolean;
  domain?: string;
  maxAgeS: number;
}

export function serializeCookie(name: string, value: string, o: CookieOptions): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Max-Age=${o.maxAgeS}`, "Path=/", "SameSite=Lax"];
  if (o.domain) parts.push(`Domain=${o.domain}`);
  if (o.secure) parts.push("Secure");
  if (o.httpOnly) parts.push("HttpOnly");
  return parts.join("; ");
}

export const newCsrfToken = (): string => randomBytes(32).toString("base64url");

/** `Set-Cookie` values for a new session: the httpOnly session cookie and a fresh CSRF cookie. */
export function sessionCookies(
  config: Pick<Config, "NODE_ENV" | "COOKIE_DOMAIN">,
  token: string,
  csrf: string = newCsrfToken(),
): string[] {
  const base = {
    secure: config.NODE_ENV === "production",
    domain: config.COOKIE_DOMAIN,
    maxAgeS: SESSION_MAX_AGE_S,
  };
  return [
    serializeCookie(SESSION_COOKIE, token, { ...base, httpOnly: true }),
    serializeCookie(CSRF_COOKIE, csrf, { ...base, httpOnly: false }),
  ];
}

/** Expires both session cookies so the browser drops them on sign-out. */
export function clearedSessionCookies(config: Pick<Config, "NODE_ENV" | "COOKIE_DOMAIN">): string[] {
  const base = {
    secure: config.NODE_ENV === "production",
    domain: config.COOKIE_DOMAIN,
    maxAgeS: 0,
  };
  return [
    serializeCookie(SESSION_COOKIE, "", { ...base, httpOnly: true }),
    serializeCookie(CSRF_COOKIE, "", { ...base, httpOnly: false }),
  ];
}

/** Constant-time comparison of the CSRF header with the CSRF cookie. */
export function csrfMatches(header: string | undefined, cookie: string | undefined): boolean {
  if (!header || !cookie) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(cookie);
  return a.length === b.length && timingSafeEqual(a, b);
}
