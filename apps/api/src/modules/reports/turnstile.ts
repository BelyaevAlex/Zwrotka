import { ApiError } from "../../http/errors";

export const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 5_000;

/** Minimal fetch used for siteverify, injectable for tests. */
export type TurnstileFetch = (
  url: string,
  init: { method: "POST"; body: URLSearchParams; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export const botCheckFailed = () =>
  new ApiError(422, "BOT_CHECK_FAILED", "Bot check failed", "Turnstile token is missing or invalid");

/**
 * Verifies a Cloudflare Turnstile token (design P8). Throws 422 BOT_CHECK_FAILED when the token
 * is missing or rejected, 503 BOT_CHECK_UNAVAILABLE when Cloudflare cannot be reached.
 */
export async function verifyTurnstile(
  fetchFn: TurnstileFetch,
  secret: string,
  token: string | undefined,
  remoteIp?: string,
): Promise<void> {
  if (!token) throw botCheckFailed();
  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp) body.set("remoteip", remoteIp);
  let result: { success?: unknown };
  try {
    const res = await fetchFn(TURNSTILE_VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`siteverify HTTP ${res.status}`);
    result = (await res.json()) as { success?: unknown };
  } catch {
    throw new ApiError(503, "BOT_CHECK_UNAVAILABLE", "Bot check unavailable", undefined, {
      "Retry-After": "5",
    });
  }
  if (result.success !== true) throw botCheckFailed();
}
