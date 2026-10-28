import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FOOTER_DISCLAIMER } from "./components/SiteLayout";
import { renderAt } from "./test/render";

describe("landing page", () => {
  it("explains BottleMap in Polish with the brand disclaimer", () => {
    const { container } = renderAt("/");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Sprawdź butelkomat");
    expect(screen.getByText("Status na żywo — z procentem pewności")).toBeTruthy();
    expect(screen.getByText(/Prognoza: czy pełny automat/)).toBeTruthy();
    expect(screen.getByText(FOOTER_DISCLAIMER)).toBeTruthy();
    // Mockup typo fixed: butelkomat, not paczkomat.
    expect(screen.getByRole("heading", { name: "Jak działa butelkomat?" })).toBeTruthy();
    expect(container.textContent).not.toMatch(/paczkomat/i);
  });

  it("does not use Żabka logo images or claim a partnership", () => {
    const { container } = renderAt("/");
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(container.textContent).not.toMatch(/we współpracy z Żabk|partner(em)? Żabki|oficjaln/i);
  });

  it("links to the developer portal", () => {
    renderAt("/");
    const links = screen.getAllByRole("link", { name: /Publiczne API|Dla deweloperów/ });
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
