## 1. Startup

- [x] 1.1 Splash screen in index.html (light/dark, progress text, fade-out)
- [x] 1.2 Shared query options for hooks and preloading (queries.ts, statusFeed.ts)
- [x] 1.3 startup.ts: preload all screen chunks, map style and tab data with an 8 s cap; main.tsx renders after it
- [x] 1.4 Tests for the preloader (all loaders called, timeout, failures ignored)
- [x] 1.5 Splash and blocking preload only on app routes; landing renders at once with background preload; in-app loading gate; 20 s watchdog; map fallback without WebGL; no default "Działa teraz" filter in OSM mode

## 2. Serving

- [x] 2.1 `preview:osm` script and preview proxy; run locally from the production build
