import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FOOTER_DISCLAIMER } from "./components/SiteLayout";
import { renderAt } from "./test/render";

describe("landing page", () => {
  it("presents Zwrotka in Polish with the brand disclaimer", () => {
    const { container } = renderAt("/");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Wszystkie automaty kaucyjne na jednej mapie",
    );
    expect(screen.getByRole("heading", { name: "Oddaj w trzech krokach" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Tarcza\s*Zwrotki/ })).toBeTruthy();
    expect(screen.getByText(FOOTER_DISCLAIMER)).toBeTruthy();
    expect(container.textContent).not.toMatch(/paczkomat/i);
  });

  it("does not claim a partnership with any store chain", () => {
    const { container } = renderAt("/");
    expect(container.textContent).not.toMatch(
      /we współpracy z|partner(em)? (Żabki|Lidla|Biedronki)|oficjaln/i,
    );
  });

  it("sends every download button to the app", () => {
    renderAt("/");
    const downloads = screen.getAllByRole("link", { name: /Pobierz Zwrotkę|App Store|Google Play/ });
    expect(downloads.length).toBeGreaterThanOrEqual(5);
    expect(new Set(downloads.map((a) => a.getAttribute("href"))).size).toBe(1);
  });

  it("links to the developer portal", () => {
    renderAt("/");
    const links = screen.getAllByRole("link", { name: /Dla sklepów|Dla deweloperów/ });
    expect(links.some((a) => a.getAttribute("href") === "/developers")).toBe(true);
  });
});

describe("developer portal", () => {
  it("documents auth, rate limits and webhook signature verification", () => {
    renderAt("/developers");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("BottleMap API");
    expect(screen.getByRole("heading", { name: "Uwierzytelnianie" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Limity zapytań" })).toBeTruthy();
    expect(screen.getByText("Weryfikacja podpisu — Node.js")).toBeTruthy();
    expect(document.body.textContent).toContain("timingSafeEqual");
    expect(document.body.textContent).toContain("Retry-After");
  });

  it("shows the token form on /developers/keys when signed out", () => {
    renderAt("/developers/keys");
    expect(screen.getByLabelText("Token dewelopera")).toBeTruthy();
  });

  it("renders a 404 page for unknown routes", () => {
    renderAt("/nope");
    expect(screen.getByRole("heading", { name: "Nie ma takiej strony" })).toBeTruthy();
  });
});
