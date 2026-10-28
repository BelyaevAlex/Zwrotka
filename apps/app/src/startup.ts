/**
 * Startup preloading (change app-startup-preload): before the first render, load every screen's
 * code and the main tabs' data in parallel, so later navigation never waits. Bounded by a timeout;
 * failures are ignored here and surface later in the screens' own error states.
 */
import type { QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import {
  favouritesQuery,
  meQuery,
  nearbyQuery,
  notificationPrefsQuery,
  pointsQuery,
  rankingQuery,
  rewardsQuery,
} from "./api/queries";
import { statusFeedQuery } from "./api/statusFeed";
import { config } from "./config";
import { readDefaultFilter } from "./preferences";

/** Screen chunks; `App` uses the same loaders for `lazy()`, so preloaded chunks resolve instantly. */
export const screenLoaders = {
  MapScreen: () => import("./screens/MapScreen"),
  StoreScreen: () => import("./screens/StoreScreen"),
  ReportScreen: () => import("./screens/ReportScreen"),
  RewardsScreen: () => import("./screens/RewardsScreen"),
  HistoryScreen: () => import("./screens/HistoryScreen"),
  AccountScreen: () => import("./screens/AccountScreen"),
  SearchScreen: () => import("./screens/SearchScreen"),
  ZappkaCallback: () => import("./screens/ZappkaCallback"),
  LandingScreen: () => import("./screens/LandingScreen"),
  WalletScreen: () => import("./screens/WalletScreen"),
  VouchersScreen: () => import("./screens/VouchersScreen"),
  VoucherScreen: () => import("./screens/VoucherScreen"),
  NewVoucherScreen: () => import("./screens/NewVoucherScreen"),
  FiltersScreen: () => import("./screens/FiltersScreen"),
  OnboardingScreen: () => import("./screens/OnboardingScreen"),
};

export const STARTUP_TIMEOUT_MS = 8_000;

export interface PreloadOptions {
  timeoutMs?: number;
  onProgress?: (done: number, total: number) => void;
  /** Overridable for tests. */
  loaders?: Record<string, () => Promise<unknown>>;
  /** Extra work, e.g. warming the basemap style; defaults to the map style for the current theme. */
  extra?: (() => Promise<unknown>)[];
}

const prefersDark = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;

/** Warms the HTTP cache with the basemap style so the map draws without a second round trip. */
const warmMapStyle = async () => {
  await fetch(config.mapStyleUrl(prefersDark() ? "dark" : "light"), { mode: "cors" });
};

/**
 * Resolves when everything has loaded or the timeout elapsed, whichever comes first.
 * Returns whether everything finished in time.
 */
export async function preloadApp(client: QueryClient, opts: PreloadOptions = {}): Promise<boolean> {
  const { timeoutMs = STARTUP_TIMEOUT_MS, onProgress, loaders = screenLoaders } = opts;
  const filter = readDefaultFilter();
  const queries = [
    meQuery,
    pointsQuery,
    favouritesQuery,
    notificationPrefsQuery,
    rewardsQuery,
    rankingQuery,
    statusFeedQuery,
    nearbyQuery(config.defaultCenter, filter ? [filter] : []),
  ];
  const tasks: (() => Promise<unknown>)[] = [
    ...Object.values(loaders),
    ...(opts.extra ?? [warmMapStyle]),
    ...queries.map((q) => () => client.prefetchQuery(q as Parameters<QueryClient["prefetchQuery"]>[0])),
  ];

  const total = tasks.length;
  let done = 0;
  onProgress?.(done, total);
  const all = Promise.allSettled(
    tasks.map((t) =>
      Promise.resolve()
        .then(t)
        .finally(() => onProgress?.(++done, total)),
    ),
  ).then(() => true);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  try {
    return await Promise.race([all, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// ---- one shared preload per page load ------------------------------------------------------

export interface PreloadState {
  ready: boolean;
  done: number;
  total: number;
}

let state: PreloadState = { ready: true, done: 0, total: 0 };
let current: Promise<boolean> | null = null;
const listeners = new Set<() => void>();
const emit = (next: PreloadState) => {
  state = next;
  for (const l of listeners) l();
};

/**
 * Starts the preload once (later calls return the same promise). The landing page starts it in
 * the background without waiting; app screens wait for it (see main.tsx and AppLayout).
 */
export function startPreload(client: QueryClient, opts: PreloadOptions = {}): Promise<boolean> {
  if (current) return current;
  emit({ ready: false, done: 0, total: 0 });
  current = preloadApp(client, {
    ...opts,
    onProgress: (done, total) => {
      opts.onProgress?.(done, total);
      emit({ ...state, done, total });
    },
  }).finally(() => emit({ ...state, ready: true }));
  return current;
}

/** Preload progress for React; `ready` is true when no preload was started (e.g. in tests). */
export function usePreloadState(): PreloadState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** For tests. */
export function resetPreloadForTests(): void {
  current = null;
  state = { ready: true, done: 0, total: 0 };
}
