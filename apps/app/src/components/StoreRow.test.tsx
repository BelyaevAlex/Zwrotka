import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { store } from "../lib/fixtures";
import { StoreRow } from "./StoreRow";

const feed = new Map() as unknown as Parameters<typeof StoreRow>[0]["feed"];

describe("StoreRow chain mark", () => {
  it("shows the store's own chain instead of żabka", () => {
    render(<StoreRow store={store({ chain: "Lidl sp. z o.o", chainKey: "lidl" })} feed={feed} />);
    // The chain's name on a tile in the chain's colour (no logo artwork).
    const tile = screen.getByRole("img", { name: "Lidl" });
    expect(tile.textContent).toBe("Lidl");
    expect(tile.style.background).toBe("rgb(0, 80, 170)");
    expect(screen.queryByText("żabka")).toBeNull();
  });

  it("shows a neutral Butelkomat mark when the chain is unknown", () => {
    render(<StoreRow store={store({ chain: null, chainKey: null })} feed={feed} />);
    expect(screen.getByRole("img", { name: "Butelkomat" })).toBeTruthy();
  });
});
