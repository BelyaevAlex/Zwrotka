import { describe, expect, it } from "vitest";
import { createDemoState, handleDemoRequest } from "./server";

const call = (state: ReturnType<typeof createDemoState>, method: string, path: string, body?: unknown) =>
  handleDemoRequest(
    state,
    new Request(`http://localhost:5174${path}`, {
      method,
      headers: { "Content-Type": "application/json", "Idempotency-Key": "k-1" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );

describe("demo API", () => {
  it("lists nearest stores with the mockup's Piotrkowska 112 first", async () => {
    const res = await call(createDemoState(), "GET", "/v1/stores/nearby?lat=51.7592&lng=19.456&limit=5");
    const { items } = await res.json();
    expect(items).toHaveLength(5);
    expect(items[0].name).toBe("Piotrkowska 112");
    expect(items[0].machines[0].status.confidence).toBe(0.92);
  });

  it("applies filters", async () => {
    const res = await call(
      createDemoState(),
      "GET",
      "/v1/stores/nearby?lat=51.7592&lng=19.456&limit=50&filters=works_now",
    );
    const { items } = await res.json();
    expect(items.length).toBeGreaterThan(0);
    expect(
      items.every(
        (s: { machines: { status: { status: string } }[] }) => s.machines[0]!.status.status === "WORKING",
      ),
    ).toBe(true);
  });

  it("a report changes the machine status and adds pending points", async () => {
    const state = createDemoState();
    const res = await call(state, "POST", "/v1/reports", {
      machineId: "demo-m1",
      kind: "FULL",
      location: { lat: 51.7603, lng: 19.4564 },
      accuracyM: 10,
    });
    expect(res.status).toBe(201);
    expect((await res.json()).status.status).toBe("FULL");
    const points = await (await call(state, "GET", "/v1/me/points")).json();
    expect(points.pending).toBe(10);
    expect(points.level.name).toBe("Złoty");
  });

  it("redeems once per idempotency key", async () => {
    const state = createDemoState();
    const a = await (await call(state, "POST", "/v1/rewards/kawa-zabka/redeem")).json();
    const b = await (await call(state, "POST", "/v1/rewards/kawa-zabka/redeem")).json();
    expect(a.balance).toBe(240);
    expect(b).toEqual(a);
  });

  it("serves a 24-bucket history and a status feed", async () => {
    const state = createDemoState();
    const history = await (await call(state, "GET", "/v1/machines/demo-m1/history?window=24h")).json();
    expect(history.buckets).toHaveLength(24);
    const feed = await (await call(state, "GET", "/v1/status-feed")).json();
    expect(feed.entries).toHaveLength(state.stores.length);
  });
});
