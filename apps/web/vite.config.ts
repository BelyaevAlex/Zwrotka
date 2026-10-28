import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  server: {
    // Mirrors the nginx config of the production image: the API answers on the same origin,
    // so no API host has to be configured for local development either.
    proxy: {
      "/v1": { target: process.env.VITE_DEV_API_TARGET ?? "http://localhost:3000", changeOrigin: true },
      "/tiles": { target: process.env.VITE_DEV_API_TARGET ?? "http://localhost:3000", changeOrigin: true },
    },
  },
  build: {
    // swagger-ui-react is large; it is code-split into the /developers/docs route chunk.
    chunkSizeWarningLimit: 2500,
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: false,
  },
});
