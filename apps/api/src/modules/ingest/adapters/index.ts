import type { Config } from "../../../config";
import type { CatalogSource } from "../models";
import { FakeZabkaAdapter, loadFixture, type FakeFixture } from "./fake";
import { HttpZabkaAdapter } from "./http";
import { toMachineInput, toStoreInput, toTelemetryInput } from "./mapping";
import { collect, type ZabkaPort } from "./types";

export { detectCapabilities } from "./types";
export type { ZabkaPort } from "./types";

/** Selects the adapter from `ZABKA_ADAPTER` (fake | http). */
export function createZabkaPort(
  config: Pick<
    Config,
    "ZABKA_ADAPTER" | "FAKE_TELEMETRY_PER_MIN" | "ZABKA_BASE_URL" | "ZABKA_CLIENT_ID" | "ZABKA_CLIENT_SECRET"
  >,
  opts: { now?: () => Date; fixture?: FakeFixture } = {},
): ZabkaPort {
  if (config.ZABKA_ADAPTER === "http") {
    return new HttpZabkaAdapter({
      baseUrl: config.ZABKA_BASE_URL,
      clientId: config.ZABKA_CLIENT_ID,
      clientSecret: config.ZABKA_CLIENT_SECRET,
    });
  }
  return new FakeZabkaAdapter({
    fixture: opts.fixture ?? loadFixture(),
    telemetryPerMin: config.FAKE_TELEMETRY_PER_MIN,
    now: opts.now,
    zappka: true,
  });
}

/** Exposes the port to the rest of ingest in internal terms only. */
export function toCatalogSource(port: ZabkaPort): CatalogSource {
  const telemetry = port.telemetry?.bind(port);
  return {
    stores: async (since) => (await collect(port.listStores(since))).map(toStoreInput),
    machines: async (storeId) => (await collect(port.listMachines(storeId))).map(toMachineInput),
    ...(telemetry
      ? { telemetry: async (since: Date) => (await collect(telemetry(since))).map(toTelemetryInput) }
      : {}),
  };
}
