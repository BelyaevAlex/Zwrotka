import { ThemeProvider } from "@bottlemap/ui-app";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation as useRouterLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppLayout } from "../AppLayout";
import { resetOnboardingGate } from "../components/OnboardingGate";
import {
  ONBOARDING_DONE_KEY,
  completeOnboarding,
  isOnboardingDone,
  rememberReturnTo,
  returnPath,
  shouldShowWelcome,
  startConsents,
} from "../lib/onboarding";
import { LocationProvider } from "../location/LocationProvider";
import OnboardingScreen from "./OnboardingScreen";

function Where({ name }: { name: string }) {
  const { pathname, search } = useRouterLocation();
  return (
    <p>
      {name} @ {pathname}
      {search}
    </p>
  );
}

function renderApp(path: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ThemeProvider>
        <LocationProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route
                path="/witaj"
                element={
                  <>
                    <OnboardingScreen />
                    <Where name="Witaj" />
                  </>
                }
              />
              <Route element={<AppLayout />}>
                <Route path="/mapa" element={<Where name="Mapa" />} />
                <Route path="/store/:id" element={<Where name="Sklep" />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </LocationProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

const click = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  localStorage.removeItem(ONBOARDING_DONE_KEY); // setup.ts marks it done for the other suites
  resetOnboardingGate();
});

describe("onboarding state", () => {
  it("starts only from the map entry and only until it is done", () => {
    expect(shouldShowWelcome("/mapa")).toBe(true);
    expect(shouldShowWelcome("/store/s1")).toBe(false);
    startConsents();
    expect(shouldShowWelcome("/mapa")).toBe(false);
    completeOnboarding();
    expect(isOnboardingDone()).toBe(true);
    expect(shouldShowWelcome("/mapa")).toBe(false);
  });

  it("only remembers same-app return paths", () => {
    rememberReturnTo("/mapa?store=s1");
    expect(returnPath()).toBe("/mapa?store=s1");
    rememberReturnTo("//evil.example/x");
    expect(returnPath()).toBe("/mapa");
    rememberReturnTo("/witaj");
    expect(returnPath()).toBe("/mapa");
  });
});

describe("first run", () => {
  it("sends a first map visit to the welcome; Pomiń returns to the exact URL for good", async () => {
    renderApp("/mapa?store=s1");
    expect(await screen.findByRole("heading", { name: "zwrotka" })).toBeTruthy();
    expect(screen.getByText("Witaj @ /witaj")).toBeTruthy();

    click("Pomiń");
    expect(await screen.findByText("Mapa @ /mapa?store=s1")).toBeTruthy();
    expect(isOnboardingDone()).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("never interrupts a deep link (e.g. from a push notification)", async () => {
    renderApp("/store/s1");
    expect(await screen.findByText("Sklep @ /store/s1")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(isOnboardingDone()).toBe(false);
  });

  it("is not shown again once done", async () => {
    completeOnboarding();
    renderApp("/mapa");
    expect(await screen.findByText("Mapa @ /mapa")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("steps through the phone flow to the consents over the map; Nie teraz finishes", async () => {
    renderApp("/mapa");
    click(/Zaczynamy/);
    expect(screen.getByRole("heading", { name: "Wszystkie sieci. Jedna mapa." })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Krok 1 z 4" })).toBeTruthy();
    click(/Dalej/);
    expect(screen.getByRole("heading", { name: "Sprawdź, zanim wyjdziesz z workiem." })).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByRole("heading", { name: "Wszystkie sieci. Jedna mapa." })).toBeTruthy();
    click(/Dalej/);
    click(/Dalej/);
    expect(screen.getByRole("heading", { name: "Bony z każdej sieci w jednym portfelu." })).toBeTruthy();
    click(/Dalej/);

    const dialog = await screen.findByRole("dialog", { name: "Pozwól nam pomóc." });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByText("Mapa @ /mapa")).toBeTruthy();
    expect(isOnboardingDone()).toBe(false);

    click("Nie teraz");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(isOnboardingDone()).toBe(true);
  });

  it("asks for the location when allowed and keeps focus inside the dialog", async () => {
    const getCurrentPosition = vi.fn();
    vi.stubGlobal("navigator", {
      ...navigator,
      geolocation: { getCurrentPosition, watchPosition: vi.fn(), clearWatch: vi.fn() },
    });
    startConsents();
    renderApp("/mapa");
    const dialog = await screen.findByRole("dialog");

    const location = screen.getByRole("switch", { name: /Lokalizacja/ });
    expect(location.getAttribute("aria-checked")).toBe("true");
    // jsdom has no Push API: the notification consent is offered as unavailable.
    const push = screen.getByRole("switch", { name: /Powiadomienia/ });
    expect(push.getAttribute("aria-checked")).toBe("false");
    expect((push as HTMLButtonElement).disabled).toBe(true);

    // Focus starts inside and Tab wraps from the last control back to the first.
    const buttons = [...dialog.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
    expect(document.activeElement).toBe(buttons[0]);
    buttons[buttons.length - 1]!.focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(buttons[0]);

    click(/Zezwól i zaczynamy/);
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(isOnboardingDone()).toBe(true);
  });

  it("does not ask for the location when its switch is off; Escape dismisses", async () => {
    const getCurrentPosition = vi.fn();
    vi.stubGlobal("navigator", {
      ...navigator,
      geolocation: { getCurrentPosition, watchPosition: vi.fn(), clearWatch: vi.fn() },
    });
    startConsents();
    renderApp("/mapa");
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("switch", { name: /Lokalizacja/ }));
    expect(screen.getByRole("switch", { name: /Lokalizacja/ }).getAttribute("aria-checked")).toBe("false");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(isOnboardingDone()).toBe(true);
  });
});
