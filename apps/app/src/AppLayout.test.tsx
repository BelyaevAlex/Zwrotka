import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppLayout } from "./AppLayout";
import { resetPreloadForTests, startPreload } from "./startup";
import { mockApi } from "./test/mockApi";

afterEach(() => {
  resetPreloadForTests();
  vi.unstubAllGlobals();
});

const layout = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/rewards"]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/rewards" element={<p>Nagrody screen</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("AppLayout and startup preloading", () => {
  it("shows the app loading screen while preloading runs (e.g. entered from the landing page)", async () => {
    mockApi({});
    let finish!: () => void;
    const pending = new Promise<void>((r) => (finish = r));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const done = startPreload(client, { loaders: { slow: () => pending }, extra: [], timeoutMs: 5000 });
    layout();
    expect(screen.getByRole("status", { name: "Ładowanie aplikacji" })).toBeTruthy();
    expect(screen.queryByText("Nagrody screen")).toBeNull();
    finish();
    await done;
    expect(await screen.findByText("Nagrody screen")).toBeTruthy();
  });

  it("renders screens directly when nothing is preloading", () => {
    layout();
    expect(screen.getByText("Nagrody screen")).toBeTruthy();
  });
});
