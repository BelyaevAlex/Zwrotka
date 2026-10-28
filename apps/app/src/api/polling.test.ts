import { QueryClient } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nearbyQuery, queryKeys } from "./queries";
import { SSE_MAX_ERRORS, syncStatusFromFeed, useMachineEvents } from "./sse";
import { statusFeedQuery } from "./statusFeed";

const feed = (status: "WORKING" | "FULL", pct = 90) => ({
  generatedAt: "2026-10-28T20:00:00Z",
  entries: [["m1", status, pct, 0, 1793217600] as [string, "WORKING" | "FULL", number, 0 | 1, number]],
});

afterEach(() => vi.unstubAllGlobals());

describe("no per-machine polling", () => {
  it("syncs a machine's status from the status feed without a request", () => {
    const qc = new QueryClient();
    expect(syncStatusFromFeed(qc, "m1", feed("FULL", 80))).toBe(true);
    expect(qc.getQueryData(queryKeys.machineStatus("m1"))).toMatchObject({
      machineId: "m1",
      status: "FULL",
      confidence: 0.8,
      queue: false,
    });
    // Same entry again: nothing to do.
    expect(syncStatusFromFeed(qc, "m1", feed("FULL", 80))).toBe(false);
    expect(syncStatusFromFeed(qc, "unknown", feed("FULL", 80))).toBe(false);
  });

  it("the details view follows feed updates instead of polling", () => {
    const qc = new QueryClient();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("EventSource", undefined);
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children);
    const { result } = renderHook(() => useMachineEvents("m1"), { wrapper });
    expect(result.current).toBe("polling");
    act(() => {
      qc.setQueryData(statusFeedQuery.queryKey, feed("WORKING"));
    });
    expect(qc.getQueryData(queryKeys.machineStatus("m1"))).toMatchObject({ status: "WORKING" });
    act(() => {
      qc.setQueryData(statusFeedQuery.queryKey, feed("FULL", 70));
    });
    expect(qc.getQueryData(queryKeys.machineStatus("m1"))).toMatchObject({ status: "FULL", confidence: 0.7 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("small moves of the map keep the same nearby query key", () => {
    // Two points ~60 m apart inside one ~250 m grid cell (cells have edges, like any rounding).
    const a = nearbyQuery({ lat: 51.7592, lng: 19.4556 }, []).queryKey;
    const b = nearbyQuery({ lat: 51.7597, lng: 19.456 }, []).queryKey;
    const far = nearbyQuery({ lat: 51.7692, lng: 19.456 }, []).queryKey; // ~1.1 km away
    expect(b).toEqual(a);
    expect(far).not.toEqual(a);
  });

  it(`gives up on SSE after ${SSE_MAX_ERRORS} errors instead of reconnecting forever`, async () => {
    const instances: FakeES[] = [];
    class FakeES {
      static CLOSED = 2;
      readyState = 0;
      closed = false;
      listeners: Record<string, (() => void)[]> = {};
      constructor() {
        instances.push(this);
      }
      addEventListener(t: string, f: () => void) {
        (this.listeners[t] ??= []).push(f);
      }
      emit(t: string) {
        for (const f of this.listeners[t] ?? []) f();
      }
      close() {
        this.closed = true;
      }
    }
    vi.stubGlobal("EventSource", FakeES);
    const { config } = await import("../config");
    const mode = config.sessionMode;
    (config as { sessionMode: string }).sessionMode = "cookie";
    const { session } = await import("./session.default");
    vi.spyOn(session, "ensure").mockResolvedValue();
    const qc = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children);
    const { result } = renderHook(() => useMachineEvents("m1"), { wrapper });
    await act(async () => {});
    const es = instances[0]!;
    for (let i = 0; i < SSE_MAX_ERRORS; i++) act(() => es.emit("error"));
    expect(es.closed).toBe(true);
    expect(result.current).toBe("polling");
    (config as { sessionMode: string }).sessionMode = mode;
  });
});
