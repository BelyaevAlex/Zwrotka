import { defineConfig } from "vitest/config";

// Only the pure TypeScript modules are unit-tested; React Native screens are verified by typecheck.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
