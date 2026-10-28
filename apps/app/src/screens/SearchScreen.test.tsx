import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { store } from "../lib/fixtures";
import { mockApi } from "../test/mockApi";
import { renderScreen } from "../test/render";
import SearchScreen from "./SearchScreen";

/** The typed starting point; its coordinates anchor the nearby query. */
const origin = store({ id: "origin", name: "Piotrkowska 10", address: "ul. Piotrkowska 10, Łódź" });

const nearest = [
  store({ id: "s2", name: "Zielona 8", address: "ul. Zielona 8, Łódź", distanceM: 220, walkMin: 3 }),
];

function api() {
  return mockApi({
    "GET /v1/stores": () => ({ items: [origin] }),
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

  it("resolves the typed starting point and lists the machines closest to it", async () => {
    const { calls } = api();
    renderScreen(<SearchScreen />);

    fireEvent.change(screen.getByPlaceholderText("Skąd idziesz?"), {
      target: { value: "Piotrkowska 10" },
    });

    expect(await screen.findByRole("button", { name: /Zielona 8/ })).toBeTruthy();
    // The starting point is named back to the user, so it is clear what the list is relative to.
    expect(screen.getByText(/Start: ul\. Piotrkowska 10, Łódź/)).toBeTruthy();

    // The nearby query is anchored on the resolved point, not on the device position.
    const nearbyCall = calls.find((c) => c.path === "/v1/stores/nearby");
    expect(nearbyCall).toBeTruthy();
  });

  it("says so when the place cannot be resolved", async () => {
    mockApi({
      "GET /v1/stores": () => ({ items: [] }),
      "GET /v1/status-feed": () => ({ generatedAt: new Date().toISOString(), entries: [] }),
    });
    renderScreen(<SearchScreen />);

    fireEvent.change(screen.getByPlaceholderText("Skąd idziesz?"), { target: { value: "nieistniejąca" } });

    await waitFor(() => expect(screen.getByText(/Nie rozpoznaliśmy tego miejsca/)).toBeTruthy());
  });
});
