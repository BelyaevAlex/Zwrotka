import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, mockApi } from "../test/mockApi";
import { storeDetail } from "../test/fixtures";
import { renderScreen } from "../test/render";
import ReportScreen from "./ReportScreen";

vi.mock("maplibre-gl", async () => (await import("../test/maplibreMock")).maplibreModule);
vi.mock("pmtiles", () => ({
  Protocol: class {
    tile = vi.fn();
  },
}));

function geolocation() {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: (ok: PositionCallback) =>
        ok({
          coords: { latitude: 51.7592, longitude: 19.4562, accuracy: 14.6 },
          timestamp: Date.now(),
        } as GeolocationPosition),
      watchPosition: () => 1,
      clearWatch: () => undefined,
    },
  });
}

const render = () =>
  renderScreen(<ReportScreen />, { path: "/report/m1?store=s1", pattern: "/report/:machineId" });

describe("ReportScreen", () => {
  beforeEach(() => {
    geolocation();
    document.cookie = "bm_csrf=csrf-123";
  });
  afterEach(() => {
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  it("renders the mockup copy and an accessible radiogroup", async () => {
    mockApi({ "GET /v1/stores/s1": () => storeDetail() });
    render();
    expect(screen.getByRole("heading", { name: "Jak działa automat?" })).toBeTruthy();
    expect(screen.getByText("+10 pkt")).toBeTruthy();
    const group = screen.getByRole("radiogroup", { name: "Jak działa automat?" });
    expect(group.querySelectorAll('[role="radio"]')).toHaveLength(4);
    expect(await screen.findByText(/Piotrkowska 112 · .* od Ciebie/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj zdjęcie lub komentarz" }));
    const file = screen.getByLabelText(/Zrób lub wybierz zdjęcie/) as HTMLInputElement;
    expect(file.getAttribute("capture")).toBe("environment");
    expect(file.getAttribute("accept")).toContain("image/jpeg");
  });

  it("sends the report with location, accuracy and the CSRF header", async () => {
    const { calls } = mockApi({
      "GET /v1/stores/s1": () => storeDetail(),
      "POST /v1/reports": () =>
        json({ reportId: "r1", pendingPoints: 10, status: storeDetail().machines[0]!.status }, 202),
    });
    render();
    fireEvent.click(screen.getByRole("radio", { name: /Pełny/ }));
    fireEvent.click(screen.getByRole("button", { name: "Wyślij zgłoszenie" }));
    expect(await screen.findByRole("dialog", { name: "Dziękujemy za zgłoszenie!" })).toBeTruthy();
    const post = calls.find((c) => c.method === "POST" && c.path === "/v1/reports")!;
    expect(post.body).toMatchObject({
      machineId: "m1",
      kind: "FULL",
      accuracyM: 15,
      location: { lat: 51.7592, lng: 19.4562 },
    });
    expect(post.headers.get("X-CSRF-Token")).toBe("csrf-123");
    expect(post.credentials).toBe("include");
  });

  it("maps problem codes to Polish messages", async () => {
    mockApi({
      "GET /v1/stores/s1": () => storeDetail(),
      "POST /v1/reports": () => json({ code: "TOO_FAR", title: "Too far", status: 422 }, 422),
    });
    render();
    fireEvent.click(screen.getByRole("button", { name: "Wyślij zgłoszenie" }));
    expect(await screen.findByText(/Jesteś za daleko od automatu/)).toBeTruthy();
  });

  it("disables sending while offline", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    mockApi({ "GET /v1/stores/s1": () => storeDetail() });
    render();
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Wyślij zgłoszenie" }) as HTMLButtonElement).disabled).toBe(
        true,
      ),
    );
    expect(screen.getByText(/Jesteś offline/)).toBeTruthy();
  });
});
