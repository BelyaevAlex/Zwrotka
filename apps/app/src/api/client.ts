import { createClient, type Problem } from "@bottlemap/contracts";
import { config } from "../config";
import { session } from "./session.default";

/** Error carrying the RFC 9457 problem body (if any) of a failed API call. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: Partial<Problem> | undefined,
  ) {
    super(problem?.title ?? `HTTP ${status}`);
    this.name = "ApiError";
  }
  get code(): string | undefined {
    return this.problem?.code;
  }
}

/** fetch() carrying the device session (cookie + CSRF, or bearer). */
export const authedFetch = (input: Request) => session.fetch(input);

/** The app-wide typed client. Every request carries the anonymous device session. */
export const api = createClient({ baseUrl: config.apiUrl, fetch: authedFetch });

/** Unwraps an openapi-fetch result, throwing ApiError for non-2xx responses. */
export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.error !== undefined || !result.response.ok) {
    throw new ApiError(result.response.status, (result.error ?? undefined) as Partial<Problem> | undefined);
  }
  return result.data as T;
}

/** For 204 endpoints. */
export function ensureOk(result: { error?: unknown; response: Response }): void {
  if (result.error !== undefined || !result.response.ok) {
    throw new ApiError(result.response.status, (result.error ?? undefined) as Partial<Problem> | undefined);
  }
}
