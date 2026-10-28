## Decisions

- **Timeouts at the session layer.** `createSession` wraps every request (including bootstrap) in an abort signal combined with the caller's signal, default 15 s (`requestTimeoutMs`). React Query then sees an error, retries per its policy and shows the screen's error state.
- **IndexedDB is best effort.** `indexedDbTokenStore` takes the IDB factory and a timeout as parameters (testable), rejects on `onblocked`/timeout, and the store falls back to memory after the first failure. The session already treats token-store errors as "no token".
- **Demo/OSM: memory only.** Nothing there needs the token to survive a reload.
- **SW `networkTimeoutSeconds: 5`** for API GETs, matching the existing 3 s rule for the status feed.
- **Loading safety net.** `Loading` shows a hint and a reload button after 10 s.

## Risks / Trade-offs

- [Slow but working networks hit the 15 s limit] → Generous limit; React Query retries; the SW serves cached data after 5 s.
- [Memory fallback loses the bearer token on reload] → A new anonymous device session is bootstrapped; same device id from localStorage, so the API returns the same account.
