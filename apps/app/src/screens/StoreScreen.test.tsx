import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { history, prediction, storeDetail } from "../test/fixtures";
import { mockApi } from "../test/mockApi";
import { renderScreen } from "../test/render";
import MapScreen from "./MapScreen";

vi.mock("maplibre-gl", async () => (await import("../test/maplibreMock")).maplibreModule);
vi.mock("pmtiles", () => ({
  Protocol: class {
    tile = vi.fn();
  },
}));

function setup(status: Parameters<typeof storeDetail>[0], pred = prediction()) {
  const detail = storeDetail(status);
  mockApi({
    "GET /v1/stores/s1": () => detail,
    "GET /v1/machines/m1/status": () => detail.machines[0]!.status,
    "GET /v1/machines/m1/history": () => history(),
    "GET /v1/machines/m1/prediction": () => pred,
    "GET /v1/me/favourites": () => ({ items: [] }),
  });
  // Phones show store details in the map's bottom sheet (`/store/:id` redirects there).
  renderScreen(<MapScreen />, { path: "/mapa?store=s1", pattern: "/mapa" });
}

describe("Store details (map sheet)", () => {
  it("shows status, confidence, freshness, accepted types and the 24 h chart", async () => {
    setup({
      status: "WORKING",
      confidence: 0.92,
      confirmedAt: new Date(Date.now() - 4 * 60_000).toISOString(),
    });
    expect(await screen.findByRole("heading", { name: "Piotrkowska 112" })).toBeTruthy();
    expect(screen.getByText("otwarte do 23:00", { exact: false })).toBeTruthy();
    const card = screen.getByRole("region", { name: /Działa, Potwierdzone 4 min temu, 92% pewności/ });
    expect(card).toBeTruthy();
    const sheet = within(screen.getByRole("region", { name: /Szczegóły/ }));
    expect(sheet.getByText("Butelki PET").parentElement?.textContent).toContain("Przyjmuje");
    expect(sheet.getByText("Szkło").parentElement?.textContent).toContain("Nie przyjmuje");
    expect(await screen.findByRole("img", { name: /12 zgłoszeń/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zgłoś status · +10 pkt" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Prowadź" }).getAttribute("href")).toContain(
      "travelmode=walking",
    );
  });

  it("UNKNOWN shows 'brak danych' without confidence or an invented fill level", async () => {
    setup(
      { status: "UNKNOWN", confidence: 0, confirmedAt: undefined },
      prediction({ basis: "insufficient_data" }),
    );
    expect(await screen.findByRole("region", { name: "brak danych" })).toBeTruthy();
    expect(screen.getByText("Brak danych")).toBeTruthy();
    expect(screen.queryByText(/pewności/)).toBeNull();
    expect(screen.queryByText(/Zapełnienie/)).toBeNull();
    expect(screen.queryByText(/Prawdopodobnie/)).toBeNull();
  });

  it("shows the prediction phrase for a FULL machine", async () => {
    setup({ status: "FULL", confidence: 0.8 });
    expect(await screen.findByText("Prawdopodobnie opróżniony w ciągu godziny (70%)")).toBeTruthy();
  });
});
