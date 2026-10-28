import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createDeveloperClient } from "../lib/api";
import { mockApi } from "../test/mockApi";
import { WebhooksPanel } from "./WebhooksPanel";

const HOOK = {
  id: "wh_1",
  url: "https://partner.example/hook",
  events: ["machine.status_changed"],
  createdAt: "2026-10-01T10:00:00Z",
};

describe("WebhooksPanel", () => {
  it("creates a subscription with selected events and shows the signing secret", async () => {
    const calls = mockApi([
      {
        method: "GET",
        path: /\/v1\/developer\/webhooks$/,
        respond: () => ({ status: 200, body: { items: [] } }),
      },
      {
        method: "POST",
        path: /\/v1\/developer\/webhooks$/,
        respond: () => ({ status: 201, body: { ...HOOK, secret: "whsec_123" } }),
      },
    ]);
    render(<WebhooksPanel client={createDeveloperClient("t", "https://api.test")} />);
    await screen.findByText("Brak subskrypcji.");

    const submit = screen.getByRole("button", { name: "Dodaj webhook" }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText("Adres HTTPS"), { target: { value: "http://insecure.example" } });
    expect(submit.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Adres HTTPS"), { target: { value: HOOK.url } });
    fireEvent.click(screen.getByRole("checkbox", { name: "machine.prediction_changed" }));
    fireEvent.click(submit);

    expect((await screen.findByTestId("secret")).textContent).toBe("whsec_123");
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({
      url: HOOK.url,
      events: ["machine.status_changed"],
    });
    expect(screen.getByText(HOOK.url)).toBeTruthy();
  });

  it("shows failed deliveries so partners can see retries", async () => {
    mockApi([
      {
        method: "GET",
        path: /\/v1\/developer\/webhooks$/,
        respond: () => ({ status: 200, body: { items: [HOOK] } }),
      },
      {
        method: "GET",
        path: /\/v1\/developer\/webhooks\/wh_1\/deliveries$/,
        respond: () => ({
          status: 200,
          body: {
            items: [
              {
                id: "d1",
                event: "machine.status_changed",
                attempt: 3,
                status: "failed",
                responseStatus: 503,
                nextAttemptAt: "2026-10-01T10:08:00Z",
                createdAt: "2026-10-01T10:00:00Z",
              },
            ],
          },
        }),
      },
    ]);
    render(<WebhooksPanel client={createDeveloperClient("t", "https://api.test")} />);
    fireEvent.click(await screen.findByRole("button", { name: "Dostawy" }));
    expect(await screen.findByText("Błąd, ponowimy")).toBeTruthy();
    expect(screen.getByText("503")).toBeTruthy();
  });
});
