import { describe, expect, it } from "vitest";
import {
  MachineStatusSchema,
  ReportRequestSchema,
  StatusFeedSchema,
  createClient,
  openapiDocument,
} from "./index";
import { assertMatchesContract } from "./testing";

const status = {
  machineId: "m1",
  status: "WORKING",
  confidence: 0.92,
  queue: false,
  confirmedAt: "2026-10-28T17:56:00.000Z",
  sources: ["reports"],
  computedAt: "2026-10-28T18:00:00.000Z",
};

describe("contracts", () => {
  it("document is OpenAPI 3.1 with /v1 paths only", () => {
    expect(openapiDocument.openapi).toBe("3.1.0");
    expect(Object.keys(openapiDocument.paths).every((p) => p.startsWith("/v1/"))).toBe(true);
  });

  it("zod schemas validate and reject payloads", () => {
    expect(MachineStatusSchema.parse(status).confidence).toBe(0.92);
    expect(() =>
      ReportRequestSchema.parse({
        machineId: "m1",
        kind: "FULL",
        location: { lat: 99, lng: 0 },
        accuracyM: 5,
      }),
    ).toThrow();
    expect(
      StatusFeedSchema.parse({ generatedAt: status.computedAt, entries: [["m1", "FULL", 87, 0, 1761670000]] })
        .entries,
    ).toHaveLength(1);
  });

  it("assertMatchesContract accepts valid and rejects drifting responses", () => {
    expect(() => assertMatchesContract("/v1/machines/{machineId}/status", "get", 200, status)).not.toThrow();
    expect(() =>
      assertMatchesContract("/v1/machines/{machineId}/status", "get", 200, { ...status, status: "MAYBE" }),
    ).toThrow(/Contract drift/);
    expect(() =>
      assertMatchesContract("/v1/reports", "post", 422, {
        type: "https://api.bottlemap.pl/problems/too-far",
        title: "Too far",
        status: 422,
        code: "TOO_FAR",
      }),
    ).not.toThrow();
    expect(() => assertMatchesContract("/v1/stores/{storeId}", "get", 200, { id: "s1" })).toThrow(
      /Contract drift/,
    );
  });

  it("creates a typed client", () => {
    const client = createClient({ baseUrl: "https://api.bottlemap.pl" });
    expect(typeof client.GET).toBe("function");
  });
});
