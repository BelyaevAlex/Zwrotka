import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { store } from "../lib/fixtures";
import { getMapFilters, resetMapFiltersForTests } from "../lib/mapFilters";
import { history, points, prediction, storeDetail } from "../test/fixtures";
import { mockApi } from "../test/mockApi";
import { mapInstances } from "../test/maplibreMock";
import { renderScreen } from "../test/render";
import MapScreen from "./MapScreen";

vi.mock("maplibre-gl", async () => (await import("../test/maplibreMock")).maplibreModule);
vi.mock("pmtiles", () => ({
  Protocol: class {
    tile = vi.fn();
  },
}));

// Distances are recomputed on the client from the map centre (Łódź default centre), so the
// fixtures sit ~140 m and ~450 m north of it.
const nearby = [
  store({ location: { lat: 51.76046, lng: 19.456 } }),
  store({
    id: "s2",
    name: "Zielona 8",
    location: { lat: 51.76325, lng: 19.456 },
    distanceM: 450,
    walkMin: 6,
    machines: [
      {
        id: "m2",
        accepts: ["PET"],
        status: {
          machineId: "m2",
          status: "FULL",
          confidence: 0.8,
          queue: false,
          sources: ["reports"],
          computedAt: "2026-10-28T12:00:00Z",
        },
      },
    ],
  }),
];

function api() {
  const detail = storeDetail({ status: "WORKING", confidence: 0.92, confirmedAt: new Date().toISOString() });
  return mockApi({
    "GET /v1/stores/s1": () => detail,
    "GET /v1/machines/m1/status": () => detail.machines[0]!.status,
    "GET /v1/machines/m1/history": () => history(),
    "GET /v1/machines/m1/prediction": () => prediction(),
    "GET /v1/me/favourites": () => ({ items: [] }),
    "GET /v1/me/points": () => points,
    "GET /v1/stores/nearby": () => ({ items: nearby }),
    "GET /v1/status-feed": () => ({
      generatedAt: new Date().toISOString(),
      entries: [
        ["m1", "WORKING", 92, 0, null],
        ["m2", "FULL", 80, 0, null],
      ],
    }),
  });
}

describe("MapScreen", () => {
  beforeEach(() => resetMapFiltersForTests());

  it("renders the search, profile, filter chips, counts and the nearest list", async () => {
    api();
    renderScreen(<MapScreen />);
    expect(screen.getByRole("button", { name: "Gdzie oddać butelki?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Konto i ustawienia" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Filtry/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Wszystkie sieci \(9\)/ }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    // Default filter "Działa teraz" is on.
    expect(screen.getByRole("button", { name: "Działa teraz" }).getAttribute("aria-pressed")).toBe("true");
    for (const label of ["Puszki", "Szkło"]) {
      expect(screen.getByRole("button", { name: label }).getAttribute("aria-pressed")).toBe("false");
    }
    const row = await screen.findByRole("button", { name: /Piotrkowska 112.*2 min pieszo, Działa/ });
    expect(row.getAttribute("aria-current")).toBe("true");
    // FULL store is filtered out by "Działa teraz"; turning it off shows it.
    expect(screen.queryByRole("button", { name: /Zielona 8/ })).toBeNull();
    expect(screen.getByText("1 automat · 0 sieci · 1 działa")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Działa teraz" }));
    expect(await screen.findByRole("button", { name: /Zielona 8.*Pełny/ })).toBeTruthy();
    expect(screen.getByText("2 automaty · 0 sieci · 1 działa")).toBeTruthy();
    // The filter state is shared (e.g. with /filtry).
    expect(getMapFilters().keys).toEqual([]);
  });

  it("adds the store tile layer and colours markers through feature-state keyed by storeId", async () => {
    api();
    renderScreen(<MapScreen />);
    const map = mapInstances.at(-1)!;
    map.features = [
      { properties: { storeId: "s1", machineId: "m1" } },
      { properties: { storeId: "s2", machineId: "m2" } },
    ];
    act(() => map.fire("style.load"));
    expect(map.sources.get("stores")).toMatchObject({ type: "vector", promoteId: "storeId" });
    expect((map.layers.get("store-points") as { "source-layer": string })["source-layer"]).toBe("stores");
    expect(map.layers.get("store-heat")).toMatchObject({ type: "heatmap", maxzoom: 11 });
    expect((map.layers.get("store-points") as { minzoom?: number }).minzoom).toBe(10);
    await waitFor(() =>
      expect(map.featureStates).toEqual(
        expect.arrayContaining([
          { id: "s1", state: { status: "WORKING" } },
          { id: "s2", state: { status: "FULL" } },
        ]),
      ),
    );
  });

  it("asks for location only after tapping locate", async () => {
    api();
    const getCurrentPosition = vi.fn((ok: PositionCallback) =>
      ok({
        coords: { latitude: 51.76, longitude: 19.46, accuracy: 12 },
        timestamp: Date.now(),
      } as GeolocationPosition),
    );
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition, watchPosition: vi.fn(() => 1), clearWatch: vi.fn() },
    });
    renderScreen(<MapScreen />);
    await screen.findByRole("button", { name: /Piotrkowska 112/ });
    expect(getCurrentPosition).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Pokaż moją lokalizację" }));
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(1));
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: undefined });
  });

  it("opens a store's details in the sheet instead of a page, and back returns to the list", async () => {
    api();
    renderScreen(<MapScreen />, { path: "/mapa", pattern: "/mapa" });
    const sheet = () => screen.getByRole("region", { name: /Automaty w pobliżu|Szczegóły/ });
    fireEvent.click(await screen.findByRole("button", { name: /Piotrkowska 112/ }));

    expect(await screen.findByRole("heading", { name: "Piotrkowska 112" })).toBeTruthy();
    expect(sheet().getAttribute("aria-label")).toBe("Szczegóły: Piotrkowska 112");
    expect(sheet().getAttribute("data-snap")).toBe("half");
    // Centred in the visible map above the half-open sheet, not behind it.
    const fly = mapInstances.at(-1)!.flyTo.mock.calls.at(-1)![0] as { offset?: [number, number] };
    expect(fly.offset?.[0]).toBe(0);
    expect(fly.offset?.[1]).toBeLessThan(0);
    const nav = screen.getByRole("link", { name: /Prowadź/ });
    expect(nav.getAttribute("href")).toContain("travelmode=walking");
    expect(await screen.findByText("Ostatnie 24 h")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Wróć do listy" }));
    expect(await screen.findByRole("region", { name: "Automaty w pobliżu" })).toBeTruthy();
  });

  it("collapses the sheet when the user touches the map or taps locate", async () => {
    api();
    renderScreen(<MapScreen />, { path: "/mapa", pattern: "/mapa" });
    await screen.findByRole("button", { name: /Piotrkowska 112/ });
    const sheet = () => screen.getByRole("region", { name: "Automaty w pobliżu" });
    const map = mapInstances.at(-1)!;
    expect(sheet().getAttribute("data-snap")).toBe("half");

    // Our own flyTo has no originalEvent and must not collapse the sheet.
    act(() => map.fire("dragstart", {}));
    expect(sheet().getAttribute("data-snap")).toBe("half");

    act(() => map.fire("dragstart", { originalEvent: {} }));
    expect(sheet().getAttribute("data-snap")).toBe("collapsed");

    fireEvent.click(screen.getByRole("button", { name: /Zmień rozmiar/ }));
    expect(sheet().getAttribute("data-snap")).not.toBe("collapsed");
    act(() => map.fire("click", { point: { x: 1, y: 1 } }));
    expect(sheet().getAttribute("data-snap")).toBe("collapsed");

    fireEvent.click(screen.getByRole("button", { name: /Zmień rozmiar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Pokaż moją lokalizację" }));
    expect(sheet().getAttribute("data-snap")).toBe("collapsed");
  });

  it("tapping the map callout zooms to and opens that machine", async () => {
    api();
    renderScreen(<MapScreen />, { path: "/mapa", pattern: "/mapa" });
    await screen.findByRole("button", { name: /Piotrkowska 112/ });
    const map = mapInstances.at(-1)!;
    map.flyTo.mockClear();
    const callout = await screen.findByRole("button", { name: /Pokaż na mapie/ });
    fireEvent.click(callout);
    expect(await screen.findByRole("heading", { name: "Piotrkowska 112" })).toBeTruthy();
    expect(map.flyTo).toHaveBeenCalled();
    // The tap must not collapse the sheet like an empty-map tap would.
    expect(screen.getByRole("region", { name: /Szczegóły/ }).getAttribute("data-snap")).toBe("half");
  });
});
