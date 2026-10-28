import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { points } from "../test/fixtures";
import { mockApi } from "../test/mockApi";
import { renderScreen } from "../test/render";
import AccountScreen from "./AccountScreen";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile Safari/604.1";

function api() {
  return mockApi({
    "GET /v1/me": () => ({
      id: "u1",
      displayName: "Ola Kowalska",
      district: "Śródmieście",
      anonymousReports: true,
      zappkaLinked: true,
      zappkaAvailable: true,
      memberSince: "2026-03-01T00:00:00Z",
    }),
    "GET /v1/me/points": () => points,
    "GET /v1/me/favourites": () => ({ items: [] }),
    "GET /v1/me/notification-preferences": () => ({
      favouriteBroken: false,
      nearbyFull: false,
      returnReminder: false,
    }),
    "PUT /v1/me/notification-preferences": async (req) => req.json(),
    "DELETE /v1/me/location": () => undefined,
  });
}

describe("AccountScreen", () => {
  afterEach(() => {
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "jsdom" });
  });

  it("renders profile, level card and settings rows", async () => {
    api();
    renderScreen(<AccountScreen />, { path: "/account", pattern: "/account" });
    expect(await screen.findByText("Ola Kowalska")).toBeTruthy();
    expect(screen.getAllByText("Żappka połączona").length).toBeGreaterThan(0);
    expect(await screen.findByText(/^1\s240\spkt$/)).toBeTruthy();
    for (const name of [
      "Awaria w ulubionych",
      "Pełny automat w pobliżu",
      "Przypomnienie o zwrocie",
      "Anonimowe zgłoszenia",
    ]) {
      expect(await screen.findByRole("switch", { name })).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: /Domyślny filtr.*Działa teraz/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Lokalizacja.*Podczas używania/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Pomoc i kontakt/ }).getAttribute("href")).toMatch(/^mailto:/);
  });

  it("shows the home-screen guide on iOS instead of asking for notification permission", async () => {
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: IPHONE });
    const requestPermission = vi.fn();
    vi.stubGlobal("Notification", { requestPermission, permission: "default" });
    const { calls } = api();
    renderScreen(<AccountScreen />, { path: "/account", pattern: "/account" });
    fireEvent.click(await screen.findByRole("switch", { name: "Awaria w ulubionych" }));
    expect(await screen.findByRole("dialog", { name: "Dodaj do ekranu początkowego" })).toBeTruthy();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
    expect(screen.getByRole("switch", { name: "Awaria w ulubionych" }).getAttribute("aria-checked")).toBe(
      "false",
    );
  });

  it("turning location off deletes the stored location", async () => {
    const { calls } = api();
    renderScreen(<AccountScreen />, { path: "/account", pattern: "/account" });
    fireEvent.click(await screen.findByRole("button", { name: /Lokalizacja/ }));
    fireEvent.click(screen.getByRole("button", { name: "Wyłączona" }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === "DELETE" && c.path === "/v1/me/location")).toBe(true),
    );
    expect(screen.getByRole("button", { name: /Lokalizacja.*Wyłączona/ })).toBeTruthy();
  });
});
