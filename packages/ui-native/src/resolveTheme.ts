import { themes, type Theme } from "@bottlemap/tokens";

/** Picks the token set for a React Native color scheme (`null` → light). */
export function resolveTheme(scheme: string | null | undefined): Theme {
  return scheme === "dark" ? themes.dark : themes.light;
}
