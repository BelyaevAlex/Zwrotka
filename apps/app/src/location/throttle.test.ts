import { describe, expect, it, vi } from "vitest";
import { createLocationReporter, shouldSendLocation } from "./throttle";

const A = { lat: 51.7592, lng: 19.456 };
const NEAR = { lat: 51.7601, lng: 19.456 }; // ~100 m north
const FAR = { lat: 51.7622, lng: 19.456 }; // ~330 m north
const MIN = 60_000;

describe("shouldSendLocation", () => {
  it("sends the first fix", () => {
    expect(shouldSendLocation(null, A, 0)).toBe(true);
  });
  it("waits 10 minutes even after a long move", () => {
    expect(shouldSendLocation({ location: A, at: 0 }, FAR, 9 * MIN)).toBe(false);
  });
  it("requires a move of more than 200 m", () => {
    expect(shouldSendLocation({ location: A, at: 0 }, NEAR, 11 * MIN)).toBe(false);
    expect(shouldSendLocation({ location: A, at: 0 }, FAR, 11 * MIN)).toBe(true);
  });
});

describe("createLocationReporter", () => {
  it("throttles sends and remembers the last one", async () => {
    let now = 0;
    const send = vi.fn(async () => undefined);
    const save = vi.fn();
    const r = createLocationReporter({ send, now: () => now, save });
    expect(await r.offer(A)).toBe(true);
    now = 2 * MIN;
    expect(await r.offer(FAR)).toBe(false);
    now = 12 * MIN;
    expect(await r.offer(NEAR)).toBe(false);
    expect(await r.offer(FAR)).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith({ location: FAR, at: 12 * MIN });
  });

  it("does not record a failed send and resets on forget", async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const r = createLocationReporter({ send, now: () => 0 });
    expect(await r.offer(A)).toBe(false);
    expect(await r.offer(A)).toBe(true);
    r.forget();
    expect(r.last).toBeNull();
    expect(await r.offer(A)).toBe(true);
  });
});
