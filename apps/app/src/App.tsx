import { ThemeProvider } from "@bottlemap/ui-app";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { createBrowserRouter, RouterProvider, type RouteObject } from "react-router-dom";
import { ApiError } from "./api/client";
import { AppLayout } from "./AppLayout";
import { Loading } from "./components/States";
import { LocationProvider } from "./location/LocationProvider";

// Screens are code-split; the map chunk (MapLibre) loads only where a map is shown.
const MapScreen = lazy(() => import("./screens/MapScreen"));
const StoreScreen = lazy(() => import("./screens/StoreScreen"));
const ReportScreen = lazy(() => import("./screens/ReportScreen"));
const RewardsScreen = lazy(() => import("./screens/RewardsScreen"));
const HistoryScreen = lazy(() => import("./screens/HistoryScreen"));
const AccountScreen = lazy(() => import("./screens/AccountScreen"));
const VouchersScreen = lazy(() => import("./screens/VouchersScreen"));
const VoucherScreen = lazy(() => import("./screens/VoucherScreen"));
const SearchScreen = lazy(() => import("./screens/SearchScreen"));
const ZappkaCallback = lazy(() => import("./screens/ZappkaCallback"));
const LandingScreen = lazy(() => import("./screens/LandingScreen"));
const WalletScreen = lazy(() => import("./screens/WalletScreen"));
const FiltersScreen = lazy(() => import("./screens/FiltersScreen"));
const NewVoucherScreen = lazy(() => import("./screens/NewVoucherScreen"));
const OnboardingScreen = lazy(() => import("./screens/OnboardingScreen"));

const page = (el: ReactNode) => <Suspense fallback={<Loading />}>{el}</Suspense>;

export const routes: RouteObject[] = [
  // The app root is the Zwrotka home page; the installed PWA starts on the map (manifest start_url).
  { path: "/", element: page(<LandingScreen />) },
  { path: "/witaj", element: page(<OnboardingScreen />) },
  {
    element: <AppLayout />,
    children: [
      { path: "/mapa", element: page(<MapScreen />) },
      { path: "/store/:id", element: page(<StoreScreen />) },
      { path: "/report/:machineId", element: page(<ReportScreen />) },
      { path: "/filtry", element: page(<FiltersScreen />) },
      { path: "/portfel", element: page(<WalletScreen />) },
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

export function App() {
  const [client] = useState(createQueryClient);
  const [router] = useState(() => createBrowserRouter(routes, { future: { v7_relativeSplatPath: true } }));
  return (
    <Providers client={client}>
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
    </Providers>
  );
}
