import type { ExternalMachine, ExternalStore, ZabkaPort } from "./types";

export class NotImplementedError extends Error {
  readonly retryable = false;
}

const message = (what: string) =>
  `HttpZabkaAdapter.${what} is not implemented until the Żabka API documentation arrives ` +
  "(see apps/api/src/modules/ingest/README.md, assumptions A1–A7). Use ZABKA_ADAPTER=fake.";

export interface HttpZabkaOptions {
  baseUrl?: string;
  clientId?: string;
  clientSecret?: string;
}

/**
 * Placeholder for the real Żabka API client (task 5.5). Expected shape once documented (A4):
 * OAuth2 client credentials, paginated REST with `updatedSince` for delta sync, quota ≥ 1 req/s.
 * Optional capabilities (telemetry, zappka, webhooks) are deliberately absent until confirmed.
 */
export class HttpZabkaAdapter implements ZabkaPort {
  readonly name = "http";

  constructor(readonly options: HttpZabkaOptions) {}

  // eslint-disable-next-line require-yield
  async *listStores(_since?: Date): AsyncIterable<ExternalStore> {
    throw new NotImplementedError(message("listStores"));
  }

  // eslint-disable-next-line require-yield
  async *listMachines(_storeId?: string): AsyncIterable<ExternalMachine> {
    throw new NotImplementedError(message("listMachines"));
  }
}
