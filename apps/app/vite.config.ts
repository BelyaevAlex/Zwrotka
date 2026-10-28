import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

/**
 * PWA (design P2, P9). Strategy: `generateSW` — Workbox generates the service worker with the
 * precache manifest and the runtime-caching rules below; the Web Push handlers live in
 * `public/push-sw.js` and are pulled in with `importScripts` (no extra workbox-* dependencies).
 *
 * Runtime caching (P9):
 *  - vector + basemap tiles: StaleWhileRevalidate, LRU 2 000 entries
 *  - status feed: NetworkFirst with a 3 s timeout, falling back to the last cached feed
 *  - other API GETs: NetworkFirst
 *  - never cached: POST/PUT/PATCH/DELETE (Workbox routes match GET only), /v1/auth/*, SSE (/events)
 *
 * The URL matchers are serialised into the service worker, so they must not use outer variables.
 */
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: "generateSW",
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icons/*.png", "icons/*.svg", "push-sw.js"],
      manifest: {
        id: "/",
        name: "Zwrotka",
        short_name: "Zwrotka",
        description: "Wszystkie automaty kaucyjne na jednej mapie, ze statusem na żywo i portfelem bonów.",
        lang: "pl",
        dir: "ltr",
        // "/" is the home page; the installed app opens straight on the map.
        start_url: "/mapa",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        theme_color: "#3a36e8",
        background_color: "#f4f4f7",
        categories: ["utilities", "navigation", "lifestyle"],
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "/icons/maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,webmanifest}"],
        globIgnores: ["push-sw.js"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        importScripts: ["push-sw.js"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/v1\//, /^\/tiles\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith("/tiles/") ||
              (/\.(mvt|pbf)$/.test(url.pathname) && !url.pathname.endsWith(".pmtiles")) ||
              (url.hostname === "tiles.openfreemap.org" && /^\/(planet|natural_earth)\//.test(url.pathname)),
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "bm-tiles",
              expiration: { maxEntries: 2000, maxAgeSeconds: 30 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ url }) =>
              url.hostname === "tiles.openfreemap.org" && /^\/(styles|fonts|sprites)\//.test(url.pathname),
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "bm-map-style",
              expiration: { maxEntries: 300, maxAgeSeconds: 30 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname === "/v1/status-feed",
            handler: "NetworkFirst",
            options: {
              cacheName: "bm-status-feed",
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 2 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url, request }) =>
              url.pathname.startsWith("/v1/") &&
              !url.pathname.startsWith("/v1/auth/") &&
              !url.pathname.endsWith("/events") &&
              url.pathname !== "/v1/status-feed" &&
              request.headers.get("Accept") !== "text/event-stream",
            handler: "NetworkFirst",
            options: {
              cacheName: "bm-api",
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 200, maxAgeSeconds: 24 * 3600 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    port: 5174,
    strictPort: true,
    // Lets the dev server be shared through an ngrok tunnel (e.g. to test the PWA on a phone).
    allowedHosts: [".ngrok-free.app", ".trycloudflare.com"],
    // Mirrors apps/app/nginx.conf: the API answers on the app's own origin.
    proxy: {
      "/v1": { target: process.env.VITE_DEV_API_TARGET ?? "http://localhost:3000", changeOrigin: true },
      "/tiles": { target: process.env.VITE_DEV_API_TARGET ?? "http://localhost:3000", changeOrigin: true },
    },
  },
  // Production build served locally (`pnpm preview:osm`): what users get, minified and cached by the SW.
  preview: {
    port: 5174,
    strictPort: true,
    allowedHosts: [".ngrok-free.app", ".trycloudflare.com"],
    proxy: {
      "/v1": { target: process.env.VITE_DEV_API_TARGET ?? "http://localhost:3000", changeOrigin: true },
      "/tiles": { target: process.env.VITE_DEV_API_TARGET ?? "http://localhost:3000", changeOrigin: true },
    },
  },
  build: {
    // MapLibre is ~800 kB and lives in its own lazily loaded chunk.
    chunkSizeWarningLimit: 1200,
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: false,
  },
});
