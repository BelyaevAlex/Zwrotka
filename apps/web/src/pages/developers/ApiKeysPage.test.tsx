import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { mockApi } from "../../test/mockApi";
import { renderAt } from "../../test/render";

const KEY = {
  id: "key_1",
  name: "produkcja",
  prefix: "bm_live_ab12",
  tier: "free",
  createdAt: "2026-10-01T10:00:00Z",
  revokedAt: null,
};

function signIn(token = "dev-token-123") {
  renderAt("/developers/keys");
  fireEvent.change(screen.getByLabelText("Token dewelopera"), { target: { value: `Bearer ${token}` } });
  fireEvent.click(screen.getByRole("button", { name: "Zaloguj tokenem" }));
}

describe("API keys page", () => {
  it("lists keys using the pasted bearer token", async () => {
    const calls = mockApi([
      {
        method: "GET",
        path: /\/v1\/developer\/keys$/,
        respond: () => ({ status: 200, body: { items: [KEY] } }),
      },
      {
        method: "GET",
        path: /\/v1\/developer\/webhooks$/,
        respond: () => ({ status: 200, body: { items: [] } }),
      },
    ]);
    signIn();
    expect(await screen.findByText("produkcja")).toBeTruthy();
    expect(screen.getByText("Brak subskrypcji.")).toBeTruthy();
    const keysCall = calls.find((c) => c.path === "/v1/developer/keys");
    expect(keysCall?.auth).toBe("Bearer dev-token-123");
    expect(sessionStorage.getItem("bottlemap.developerToken")).toBe("dev-token-123");
  });

  it("creates a key and shows its secret once", async () => {
    const calls = mockApi([
      {
        method: "GET",
        path: /\/v1\/developer\/keys$/,
        respond: () => ({ status: 200, body: { items: [] } }),
      },
      {
        method: "GET",
        path: /\/v1\/developer\/webhooks$/,
        respond: () => ({ status: 200, body: { items: [] } }),
      },
      {
        method: "POST",
        path: /\/v1\/developer\/keys$/,
        respond: () => ({
          status: 201,
          body: { ...KEY, id: "key_2", name: "test", secret: "bm_live_SECRET" },
        }),
      },
    ]);
    signIn();
    expect(await screen.findByText("Nie masz jeszcze żadnych kluczy.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Nazwa klucza"), { target: { value: "test" } });
    fireEvent.click(screen.getByRole("button", { name: "Utwórz klucz" }));
    expect((await screen.findByTestId("secret")).textContent).toBe("bm_live_SECRET");
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ name: "test" });
    fireEvent.click(screen.getByRole("button", { name: "Zapisałem, ukryj" }));
    expect(screen.queryByTestId("secret")).toBeNull();
  });

  it("rotates and revokes a key", async () => {
    const calls = mockApi([
      {
        method: "GET",
        path: /\/v1\/developer\/keys$/,
        respond: () => ({ status: 200, body: { items: [KEY] } }),
      },
      {
        method: "GET",
        path: /\/v1\/developer\/webhooks$/,
        respond: () => ({ status: 200, body: { items: [] } }),
      },
      {
        method: "POST",
        path: /\/v1\/developer\/keys\/key_1\/rotate$/,
        respond: () => ({ status: 200, body: { ...KEY, prefix: "bm_live_cd34", secret: "bm_live_ROTATED" } }),
      },
      { method: "DELETE", path: /\/v1\/developer\/keys\/key_1$/, respond: () => ({ status: 204 }) },
    ]);
    signIn();
    await screen.findByText("produkcja");

    fireEvent.click(screen.getByRole("button", { name: "Rotuj" }));
    expect((await screen.findByTestId("secret")).textContent).toBe("bm_live_ROTATED");

    fireEvent.click(screen.getByRole("button", { name: "Unieważnij" }));
    fireEvent.click(screen.getByRole("button", { name: "Potwierdź unieważnienie" }));
    expect(await screen.findByText("Unieważniony")).toBeTruthy();
    expect(calls.filter((c) => c.method === "DELETE").map((c) => c.path)).toEqual([
      "/v1/developer/keys/key_1",
    ]);
  });

  it("explains an invalid token", async () => {
    mockApi([
      {
        method: "GET",
        path: /\/v1\/developer\//,
        respond: () => ({
          status: 401,
          body: {
            type: "https://api.bottlemap.pl/problems/unauthorized",
            title: "Unauthorized",
            status: 401,
            code: "UNAUTHORIZED",
          },
        }),
      },
    ]);
    signIn("bad");
    const alerts = await screen.findAllByRole("alert");
    expect(alerts[0]?.textContent).toMatch(/Token jest nieprawidłowy/);
    fireEvent.click(screen.getByRole("button", { name: "Wyloguj" }));
    expect(screen.getByLabelText("Token dewelopera")).toBeTruthy();
    expect(sessionStorage.getItem("bottlemap.developerToken")).toBeNull();
  });
});
