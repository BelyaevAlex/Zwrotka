## 1. Session

- [x] 1.1 IndexedDB token store with timeout, onblocked and memory fallback; demo/OSM use memory
- [x] 1.2 Request and bootstrap timeout (15 s) combined with the caller's abort signal
- [x] 1.3 Tests for both

## 2. Safety nets

- [x] 2.1 Service worker `networkTimeoutSeconds: 5` for API GETs (already present in vite.config.ts; verified)
- [x] 2.2 Loading indicator offers reload after 10 s, with a test
