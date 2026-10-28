import { ThemeProvider } from "@bottlemap/ui-app";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { routes } from "./App";
import { tabForPath } from "./AppLayout";
import { LocationProvider } from "./location/LocationProvider";
import { points } from "./test/fixtures";
import { mockApi } from "./test/mockApi";

// The report and store screens render the map; jsdom has no WebGL.
vi.mock("maplibre-gl", async () => (await import("./test/maplibreMock")).maplibreModule);

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ThemeProvider>
        <LocationProvider>
          <RouterProvider router={router} />
        </LocationProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

describe("app routes", () => {
  it("opens on the Zwrotka home page, whose download buttons lead to sign-in", async () => {
    renderAt("/");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveProperty(
      "textContent",
      "Wszystkie automaty kaucyjne na jednej mapie",
    );
    const downloads = screen.getAllByRole("link", { name: /Pobierz Zwrotkę/ });
    expect(downloads.every((a) => a.getAttribute("href") === "/zaloguj")).toBe(true);
  });

  it("sign-in comes between the landing and the app", async () => {
    renderAt("/zaloguj");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveProperty("textContent", "zwrotka");
    // Signing in stays optional: the app works anonymously, so the screen always lets you in.
    const enter = screen.getByRole("button", { name: /Kontynuuj bez konta|Wejdź do aplikacji/ });
    expect(enter).toBeTruthy();
  });

  it("maps tab paths", () => {
    expect(tabForPath("/mapa")).toBe("map");
    expect(tabForPath("/")).toBeNull();
    expect(tabForPath("/history")).toBe("reports");
    expect(tabForPath("/account")).toBe("account");
    // Nagrody are reached from Konto and the points card, not from a tab.
    expect(tabForPath("/rewards")).toBeNull();
    expect(tabForPath("/bony")).toBe("vouchers");
    // The Portfel tab was removed; its yearly summary now sits on /bony.
    expect(tabForPath("/portfel")).toBeNull();
    expect(tabForPath("/bony/v1")).toBeNull();
    expect(tabForPath("/store/s1")).toBeNull();
  });

  it("renders Nagrody with progress and rewards", async () => {
    mockApi({
      "GET /v1/me": () => ({
        id: "u1",
        displayName: "Ola Kowalska",
        district: "Śródmieście",
        anonymousReports: false,
        zappkaLinked: false,
        memberSince: "2026-03-01T00:00:00Z",
      }),
      "GET /v1/me/points": () => points,
      "GET /v1/rewards": () => ({
        items: [
          { id: "r1", title: "Kawa w Żabce", cost: 1000, partner: "Żabka", affordable: true },
          {
            id: "r2",
            title: "Bilet MPK 20 min",
            cost: 1500,
            partner: "MPK Łódź",
            affordable: false,
            missing: 260,
          },
        ],
      }),
      "GET /v1/rankings/districts": () => ({
        month: "2026-10",
        items: [{ rank: 1, district: "Śródmieście", points: 5000, relative: 1 }],
      }),
      "GET /v1/status-feed": () => ({ generatedAt: new Date().toISOString(), entries: [] }),
    });
    renderAt("/rewards");
    expect(await screen.findByRole("heading", { name: "Cześć, Ola" })).toBeTruthy();
    expect(await screen.findByText(/260\sdo Platyny/)).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Odbierz" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Brakuje 260/ })).toBeTruthy();
    expect(await screen.findByText("Ranking dzielnic")).toBeTruthy();
  });

  it("hides the tab bar on the report screen", async () => {
    mockApi({ "GET /v1/status-feed": () => ({ generatedAt: new Date().toISOString(), entries: [] }) });
    renderAt("/report/m1");
    expect(await screen.findByRole("heading", { name: "Jak działa automat?" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Nawigacja główna" })).toBeNull();
  });
});
