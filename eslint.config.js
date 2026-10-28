import js from "@eslint/js";
import tseslint from "typescript-eslint";

// The Żabka API may only be touched from the ingest module (spec: zabka-integration).
const zabkaBoundary = {
  files: ["apps/**/*.ts", "apps/**/*.tsx", "packages/**/*.ts", "packages/**/*.tsx"],
  ignores: ["apps/api/src/modules/ingest/**"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: ["**/modules/ingest/adapters/**", "**/ingest/adapters/**"],
            message:
              "Żabka adapter internals are private to the ingest module. Use internal models or catalog.*/telemetry.* events.",
          },
        ],
      },
    ],
  },
};

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/.turbo/**",
      "**/.expo/**",
      "**/coverage/**",
      "**/*.generated.ts",
      "packages/ui-web/**",
      "openspec/**",
      ".claude/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Maintenance scripts run under Node, not in a browser.
    files: ["**/scripts/**/*.{mjs,js}"],
    languageOptions: {
      globals: { console: "readonly", process: "readonly", Buffer: "readonly", URL: "readonly" },
    },
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  zabkaBoundary,
);
