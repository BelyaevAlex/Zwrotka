import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import StoreScreen from "./StoreScreen";

vi.mock("maplibre-gl", async () => (await import("../test/maplibreMock")).maplibreModule);
vi.mock("pmtiles", () => ({
  Protocol: class {
    tile = vi.fn();
  },
}));

function Where() {
  const loc = useLocation();
  return <p>{`${loc.pathname}${loc.search}`}</p>;
}

describe("/store/:id on phones", () => {
  it("redirects to the map with the details sheet", async () => {
    render(
      <MemoryRouter initialEntries={["/store/s1"]}>
        <Routes>
          <Route path="/store/:id" element={<StoreScreen />} />
          <Route path="/mapa" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText("/mapa?store=s1")).toBeTruthy();
  });
});
