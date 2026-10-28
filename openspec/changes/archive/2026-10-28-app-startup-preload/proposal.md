## Why

The app felt very slow: every screen fetched its code chunk and its data only when opened, and over a tunnel the Vite dev server sent ~100 unbundled modules (MapLibre alone 4 MB, 4.3 s). Users saw blank screens and spinners on each page.

## What Changes

- A splash screen in `index.html` (pure HTML/CSS, light/dark) is visible from the first frame, before any JavaScript loads.
- Before the first render the app loads, in parallel, every screen's code (including the map/MapLibre chunk), the basemap style, and the data the tabs need (session, profile, points, rewards, district ranking, favourites, notification preferences, status feed, nearest stores). The splash shows progress.
- Loading never blocks forever: after 8 s, or when a request fails, the app opens with what it has and the rest loads in the background.
- Screens and data queries share the same query definitions, so preloaded data is used directly with no second request.
- Local runs serve the production build (`pnpm --filter @bottlemap/app preview:osm`), not the dev server, when the app is shown to others.

## Capabilities

### Modified Capabilities
- `pwa-client`: startup preloading and splash (added requirement).

## Impact

- `apps/app`: `index.html` splash, new `src/startup.ts`, `main.tsx`, `App.tsx` (shared screen loaders, injectable QueryClient), `api/queries.ts` and `api/statusFeed.ts` (shared query options), `vite.config.ts` preview proxy, package scripts.
