## Decisions

- **Splash outside React.** It lives in `index.html` so it paints before the JS bundle arrives; `main.tsx` updates its progress text and fades it out after the first render.
- **Preload, keep code splitting.** Screens stay `lazy()` (smaller first bundle, service-worker friendly), but `startup.ts` calls every loader up front, so by the time the user navigates the chunk is in the module cache and `Suspense` resolves synchronously.
- **One definition per query.** Hooks and the preloader use the same `queryKey`/`queryFn` objects; `prefetchQuery` fills the React Query cache that the screens read.
- **Bounded wait.** `Promise.allSettled` raced against an 8 s timeout; failures are ignored at startup (screens show their own error states later).
- **Nearest stores** are preloaded for the default centre and the saved default filter; with a GPS fix the map refines them afterwards.

## Risks / Trade-offs

- [First open waits for all code and data] → ~370 KB gzip on the production build (1–2 s on 4G); later opens come from the service-worker cache.
- [Dev server stays slow over tunnels] → documented: use the production preview for demos.
