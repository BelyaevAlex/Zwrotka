import { ThemeProvider } from "@bottlemap/ui-app";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { LocationProvider } from "../location/LocationProvider";

/** Renders a screen at `path` (matching `pattern`) with all app providers. */
export function renderScreen(
  ui: ReactElement,
  { path = "/", pattern = "/" }: { path?: string; pattern?: string } = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <LocationProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path={pattern} element={ui} />
            </Routes>
          </MemoryRouter>
        </LocationProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}
