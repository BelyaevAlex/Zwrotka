import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { store } from "../lib/fixtures";
import { mockApi } from "../test/mockApi";
import { renderScreen } from "../test/render";
import SearchScreen from "./SearchScreen";

const JUROWIECKA = {
  label: "Jurowiecka 1, 15-101 Białystok",
  city: "Białystok",
  street: "Jurowiecka",
  number: "1",
  postalCode: "15-101",
  location: { lat: 53.136543, lng: 23.163327 },
};

const NOWA_WIES = [
  {
    label: "1, 16-421 Nowa Wieś (gm. Suwałki)",
    city: "Nowa Wieś",
    street: null,
    number: "1",
    postalCode: "16-421",
    location: { lat: 54.06, lng: 22.98 },
  },
  {
    label: "1, 19-104 Nowa Wieś (gm. Trzcianne)",
    city: "Nowa Wieś",
    street: null,
    number: "1",
    postalCode: "19-104",
    location: { lat: 53.33, lng: 22.65 },
  },
];

const nearest = [
  store({ id: "s2", name: "Zielona 8", address: "ul. Zielona 8", distanceM: 220, walkMin: 3 }),
];

function api(addresses: unknown[] = [JUROWIECKA]) {
  return mockApi({
    "GET /v1/geocode": () => ({ items: addresses }),
    "GET /v1/stores/nearby": () => ({ items: nearest }),
    "GET /v1/status-feed": () => ({ generatedAt: new Date().toISOString(), entries: [] }),
  });
}

describe("SearchScreen", () => {
  it("asks where the user is starting from", () => {
    api();
    renderScreen(<SearchScreen />);
    expect(screen.getByPlaceholderText("Skąd idziesz?")).toBeTruthy();
    expect(screen.getByText(/Wpisz, skąd idziesz/)).toBeTruthy();
  });

  it("geocodes the typed address, then lists the machines closest to the chosen one", async () => {
    const { calls } = api();
    renderScreen(<SearchScreen />);

    fireEvent.change(screen.getByPlaceholderText("Skąd idziesz?"), {
      target: { value: "ul. Jurowiecka 1, Bialystok" },
    });

    // An address the store catalogue does not contain still resolves.
    const suggestion = await screen.findByRole("button", { name: /Start z Jurowiecka 1/ });
    expect(calls.some((c) => c.path === "/v1/geocode")).toBe(true);
    // Nothing is measured until the user has settled on a point.
    expect(calls.some((c) => c.path === "/v1/stores/nearby")).toBe(false);

    fireEvent.click(suggestion);

    expect(await screen.findByRole("button", { name: /Zielona 8/ })).toBeTruthy();
    expect(screen.getByText(/Start: Jurowiecka 1, 15-101 Białystok/)).toBeTruthy();
    expect(calls.some((c) => c.path === "/v1/stores/nearby")).toBe(true);
  });

  it("offers every village of the same name instead of guessing one", async () => {
    api(NOWA_WIES);
    renderScreen(<SearchScreen />);

    fireEvent.change(screen.getByPlaceholderText("Skąd idziesz?"), { target: { value: "Nowa Wies 1" } });

    expect(await screen.findByRole("button", { name: /gm\. Suwałki/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /gm\. Trzcianne/ })).toBeTruthy();
  });

  it("says so when the address does not exist", async () => {
    api([]);
    renderScreen(<SearchScreen />);

    fireEvent.change(screen.getByPlaceholderText("Skąd idziesz?"), { target: { value: "nieistniejąca" } });

    await waitFor(() => expect(screen.getByText(/Nie znaleźliśmy takiego adresu/)).toBeTruthy());
  });
});
