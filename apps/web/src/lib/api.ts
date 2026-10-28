import { createClient, type BottleMapClient, type components } from "@bottlemap/contracts";

export type ApiKey = components["schemas"]["ApiKey"];
export type ApiKeyWithSecret = components["schemas"]["ApiKeyWithSecret"];
export type Webhook = components["schemas"]["Webhook"];
export type WebhookEvent = components["schemas"]["WebhookEvent"];
export type WebhookDelivery = components["schemas"]["WebhookDelivery"];
export type Problem = components["schemas"]["Problem"];

/**
 * Resolved when the page loads, not when the bundle is built: the container writes
 * /runtime-config.js from its API_BASE_URL env var, so one image serves every environment.
 * Falling back to the page's own origin keeps the portal working wherever it is deployed —
 * nginx proxies /v1 and /tiles to the API (apps/web/nginx.conf).
 */
function resolveApiBaseUrl(): string {
  const candidates = [
    typeof window === "undefined" ? undefined : window.__BOTTLEMAP_CONFIG__?.apiBaseUrl,
    import.meta.env.VITE_API_BASE_URL,
  ];
  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (value) return value.replace(/\/+$/, "");
  }
  return typeof window === "undefined" ? "https://api.bottlemap.pl" : window.location.origin;
}

export const API_BASE_URL = resolveApiBaseUrl();

export const WEBHOOK_EVENTS: readonly WebhookEvent[] = [
  "machine.status_changed",
  "machine.prediction_changed",
];

/** Client for the developer endpoints, authenticated with a pasted developer bearer token. */
export function createDeveloperClient(token: string, baseUrl: string = API_BASE_URL): BottleMapClient {
  return createClient({ baseUrl, headers: { Authorization: `Bearer ${token}` } });
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Turns an openapi-fetch result into data or a readable (Polish) error. */
export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.error === undefined && result.response.ok) return result.data as T;
  const status = result.response.status;
  if (status === 401 || status === 403) {
    throw new ApiError("Token jest nieprawidłowy, wygasł albo nie ma uprawnień dewelopera.", status);
  }
  if (status === 429) {
    const retry = result.response.headers.get("Retry-After");
    throw new ApiError(`Przekroczono limit zapytań${retry ? `, spróbuj za ${retry} s` : ""}.`, status);
  }
  const problem = result.error as Partial<Problem> | undefined;
  const detail = problem?.detail ?? problem?.title;
  throw new ApiError(detail ? `Błąd API (${status}): ${detail}` : `Błąd API (${status}).`, status);
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof TypeError) return "Nie udało się połączyć z API. Sprawdź połączenie i spróbuj ponownie.";
  return err instanceof Error ? err.message : String(err);
}
