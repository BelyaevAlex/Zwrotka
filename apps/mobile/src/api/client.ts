import { createClient, type Problem } from "@bottlemap/contracts";
import { config } from "../config";
import { clearToken, ensureToken } from "./session";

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

/** Bare client used only for the device bootstrap (no auth middleware). */
const publicClient = createClient({ baseUrl: config.apiUrl });

async function bootstrapDevice(deviceId: string): Promise<string> {
  const { data, response } = await publicClient.POST("/v1/auth/device", { body: { deviceId } });
  if (!data) throw new ApiError(response.status, undefined);
  return data.token;
}

export function getToken(): Promise<string> {
  return ensureToken(bootstrapDevice);
}

/** The app-wide typed client. Every request carries the anonymous device session. */
export const api = createClient({ baseUrl: config.apiUrl });

api.use({
  async onRequest({ request, schemaPath }) {
    if (schemaPath === "/v1/auth/device") return request;
    request.headers.set("Authorization", `Bearer ${await getToken()}`);
    return request;
  },
  async onResponse({ response }) {
    // Token revoked or expired: drop it so the next request bootstraps a new session.
    if (response.status === 401) await clearToken();
    return response;
  },
});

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
