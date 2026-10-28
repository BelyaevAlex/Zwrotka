import { ThemeProvider } from "@bottlemap/ui-app";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { createBrowserRouter, RouterProvider, type RouteObject } from "react-router-dom";
import { ApiError } from "./api/client";
import { AppLayout } from "./AppLayout";
import { Loading } from "./components/States";
import { LocationProvider } from "./location/LocationProvider";
import { screenLoaders } from "./startup";

// Screens are code-split but preloaded at startup (startup.ts), so lazy() resolves immediately.
const MapScreen = lazy(screenLoaders.MapScreen);
const StoreScreen = lazy(screenLoaders.StoreScreen);
const ReportScreen = lazy(screenLoaders.ReportScreen);
const RewardsScreen = lazy(screenLoaders.RewardsScreen);
const HistoryScreen = lazy(screenLoaders.HistoryScreen);
const AccountScreen = lazy(screenLoaders.AccountScreen);
const VouchersScreen = lazy(screenLoaders.VouchersScreen);
const VoucherScreen = lazy(screenLoaders.VoucherScreen);
const SearchScreen = lazy(screenLoaders.SearchScreen);
const ZappkaCallback = lazy(screenLoaders.ZappkaCallback);
const LandingScreen = lazy(screenLoaders.LandingScreen);
const FiltersScreen = lazy(screenLoaders.FiltersScreen);
const NewVoucherScreen = lazy(screenLoaders.NewVoucherScreen);
const OnboardingScreen = lazy(screenLoaders.OnboardingScreen);
const LoginScreen = lazy(screenLoaders.LoginScreen);

const page = (el: ReactNode) => <Suspense fallback={<Loading />}>{el}</Suspense>;

export const routes: RouteObject[] = [
  // The app root is the Zwrotka home page; the installed PWA starts on the map (manifest start_url).
  // Its CTAs lead to /zaloguj, so a visitor sees what the app is, signs in, and only then enters it.
  { path: "/", element: page(<LandingScreen />) },
  { path: "/zaloguj", element: page(<LoginScreen />) },
  { path: "/witaj", element: page(<OnboardingScreen />) },
  {
    element: <AppLayout />,
    children: [
      { path: "/mapa", element: page(<MapScreen />) },
      { path: "/store/:id", element: page(<StoreScreen />) },
      { path: "/report/:machineId", element: page(<ReportScreen />) },
      { path: "/filtry", element: page(<FiltersScreen />) },
      { path: "/bony", element: page(<VouchersScreen />) },
      { path: "/bony/nowy", element: page(<NewVoucherScreen />) },
      { path: "/bony/:id", element: page(<VoucherScreen />) },
      { path: "/rewards", element: page(<RewardsScreen />) },
      { path: "/history", element: page(<HistoryScreen />) },
      { path: "/account", element: page(<AccountScreen />) },
      { path: "/search", element: page(<SearchScreen />) },
      { path: "/zappka", element: page(<ZappkaCallback />) },
      { path: "*", element: page(<MapScreen />) },
    ],
  },
];

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Do not retry business errors (4xx); retry transport/5xx twice.
        retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
      },
    },
  });
}

export function Providers({ children, client }: { children: ReactNode; client: QueryClient }) {
  return (
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <LocationProvider>{children}</LocationProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

/** `client` lets main.tsx pass the QueryClient that startup preloading already filled. */
export function App({ client: preloaded }: { client?: QueryClient } = {}) {
  const [client] = useState(() => preloaded ?? createQueryClient());
  const [router] = useState(() => createBrowserRouter(routes, { future: { v7_relativeSplatPath: true } }));
  return (
    <Providers client={client}>
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
    </Providers>
  );
}
