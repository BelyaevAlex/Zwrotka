import createFetchClient, { type ClientOptions } from "openapi-fetch";
import type { paths } from "./schema.generated";

export { openapiDocument } from "./openapi.generated";
export type { paths, components, operations } from "./schema.generated";
export * from "./zod.generated";

/** Typed API client generated from the OpenAPI contract. */
export function createClient(options: ClientOptions) {
  return createFetchClient<paths>(options);
}
export type BottleMapClient = ReturnType<typeof createClient>;

/** Problem type URIs (RFC 9457) used across the API. */
export const PROBLEM_BASE = "https://api.bottlemap.pl/problems/";
export const problemType = (code: string) => PROBLEM_BASE + code.toLowerCase().replace(/_/g, "-");
