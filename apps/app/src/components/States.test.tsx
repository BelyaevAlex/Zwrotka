import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Loading, LOADING_SLOW_AFTER_MS } from "./States";

afterEach(() => vi.useRealTimers());

describe("Loading", () => {
  it("offers a reload when loading takes too long", () => {
    vi.useFakeTimers();
    render(<Loading />);
    expect(screen.getByText("Ładowanie…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Odśwież" })).toBeNull();
    act(() => {
      vi.advanceTimersByTime(LOADING_SLOW_AFTER_MS);
    });
    expect(screen.getByText(/Długo to trwa/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Odśwież" })).toBeTruthy();
  });
});
