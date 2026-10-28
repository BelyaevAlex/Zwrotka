import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { store } from "../lib/fixtures";
import { getMapFilters, resetMapFiltersForTests } from "../lib/mapFilters";
import { mockApi } from "../test/mockApi";
import { renderScreen } from "../test/render";
import FiltersScreen from "./FiltersScreen";

vi.mock("maplibre-gl", async () => (await import("../test/maplibreMock")).maplibreModule);
vi.mock("pmtiles", () => ({
  Protocol: class {
    tile = vi.fn();
  },
}));

describe("FiltersScreen", () => {
  beforeEach(() => {
    localStorage.clear();
    resetMapFiltersForTests();
    mockApi({
      "GET /v1/stores/nearby": () => ({
        items: [store({ chain: "Lidl" }), store({ id: "s2", name: "Zielona 8", chain: "Biedronka" })],
      }),
    });
  });

  it("toggles chains, packaging and switches in the shared filter state", async () => {
    renderScreen(<FiltersScreen />, { path: "/filtry", pattern: "/filtry" });
    expect(screen.getByRole("heading", { name: "Filtry" })).toBeTruthy();
    expect(screen.getByText("9 z 9")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Pokaż 2 automaty" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Lidl" }));
    expect(screen.getByText("8 z 9")).toBeTruthy();
    expect(getMapFilters().hiddenChains).toEqual(["Lidl"]);
    expect(await screen.findByRole("button", { name: "Pokaż 1 automat" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "PET" }));
    expect(getMapFilters().pet).toBe(true);
    const open = screen.getByRole("switch", { name: /Otwarte teraz/ });
    fireEvent.click(open);
    expect(open.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("switch", { name: /Działa teraz/ }).getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Wyczyść" }));
    expect(getMapFilters()).toMatchObject({ keys: [], pet: false, openNow: false, hiddenChains: [] });
  });
});
