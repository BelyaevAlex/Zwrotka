import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { store } from "../lib/fixtures";
import { StoreRow } from "./StoreRow";

const feed = new Map() as unknown as Parameters<typeof StoreRow>[0]["feed"];

describe("StoreRow chain mark", () => {
  it("shows the store's own chain instead of żabka", () => {
    render(<StoreRow store={store({ chain: "Lidl sp. z o.o", chainKey: "lidl" })} feed={feed} />);
    // Zwrotka panels show the chain's initial on the tile (no logos); the full name is its label.
    expect(screen.getByRole("img", { name: "Lidl" }).textContent).toBe("L");
    expect(screen.queryByText("żabka")).toBeNull();
  });

  it("shows a neutral Butelkomat mark when the chain is unknown", () => {
    render(<StoreRow store={store({ chain: null, chainKey: null })} feed={feed} />);
    expect(screen.getByRole("img", { name: "Butelkomat" })).toBeTruthy();
  });
});
