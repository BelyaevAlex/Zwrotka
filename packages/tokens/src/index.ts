/**
 * BottleMap design tokens — single source of truth for web (CSS variables)
 * and React Native (typed theme object).
 */

export const radius = {
  sm: 8,
  md: 12,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const fontFamily = {
  sans: "Inter",
} as const;

export const fontSize = {
  caption: 11,
  footnote: 13,
  body: 15,
  callout: 17,
  title3: 20,
  title2: 24,
  title1: 28,
  display: 34,
} as const;

export const fontWeight = {
  regular: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
} as const;

export interface ColorTokens {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  borderStrong: string;
  text: string;
  text2: string;
  muted: string;
  subtle: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentText: string;
  hero: string;
  heroText: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  teal: string;
  idle: string;
}

/** Żabka-inspired green palette, light mode. */
export const light: ColorTokens = {
  bg: "#f4f5f3",
  surface: "#ffffff",
  surface2: "#eef0ec",
  border: "rgba(16, 24, 16, 0.08)",
  borderStrong: "rgba(16, 24, 16, 0.16)",
  text: "#0b0d0b",
  text2: "#2b302b",
  muted: "#6b716b",
  subtle: "#9aa09a",
  accent: "#0f8a3c",
  accentHover: "#0c7633",
  accentSoft: "rgba(15, 138, 60, 0.12)",
  accentText: "#ffffff",
  hero: "#0e1a3a",
  heroText: "#ffffff",
  success: "#14a44d",
  successSoft: "rgba(20, 164, 77, 0.12)",
  warning: "#f5a524",
  warningSoft: "rgba(245, 165, 36, 0.16)",
  danger: "#e5484d",
  dangerSoft: "rgba(229, 72, 77, 0.12)",
  info: "#6e56cf",
  infoSoft: "rgba(110, 86, 207, 0.12)",
  teal: "#12a594",
  idle: "#c4c8c4",
};

/** Żabka-inspired green palette, dark mode. */
export const dark: ColorTokens = {
  bg: "#000000",
  surface: "#141516",
  surface2: "#1e1f21",
  border: "rgba(255, 255, 255, 0.08)",
  borderStrong: "rgba(255, 255, 255, 0.14)",
  text: "#fafafa",
  text2: "#d4d4d8",
  muted: "#a1a1aa",
  subtle: "#6b6b73",
  accent: "#1fa34f",
  accentHover: "#25b85a",
  accentSoft: "rgba(31, 163, 79, 0.18)",
  accentText: "#ffffff",
  hero: "#16301f",
  heroText: "#ffffff",
  success: "#3ddc84",
  successSoft: "rgba(61, 220, 132, 0.14)",
  warning: "#f5a524",
  warningSoft: "rgba(245, 165, 36, 0.16)",
  danger: "#ff6369",
  dangerSoft: "rgba(255, 99, 105, 0.16)",
  info: "#8e7cf0",
  infoSoft: "rgba(142, 124, 240, 0.18)",
  teal: "#2ec4b2",
  idle: "#3a3b3e",
};

export type ThemeName = "light" | "dark";

export interface Theme {
  name: ThemeName;
  colors: ColorTokens;
  radius: typeof radius;
  spacing: typeof spacing;
  fontFamily: typeof fontFamily;
  fontSize: typeof fontSize;
  fontWeight: typeof fontWeight;
}

export const themes: Record<ThemeName, Theme> = {
  light: { name: "light", colors: light, radius, spacing, fontFamily, fontSize, fontWeight },
  dark: { name: "dark", colors: dark, radius, spacing, fontFamily, fontSize, fontWeight },
};

/**
 * The original @bottlemap/ui landing-kit values, kept so the landing page renders
 * exactly as before. Keys are CSS variable names without the `--bm-` prefix.
 */
export const legacy: Record<string, string> = {
  font: '"Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  bg: "#060607",
  surface: "#141417",
  "surface-2": "#1e1e22",
  glass: "rgba(255, 255, 255, 0.04)",
  "glass-strong": "rgba(255, 255, 255, 0.07)",
  border: "rgba(255, 255, 255, 0.08)",
  "border-strong": "rgba(255, 255, 255, 0.14)",
  text: "#fafafa",
  "text-2": "#d4d4d8",
  muted: "#a1a1aa",
  subtle: "#6b6b73",
  accent: "#0485f7",
  "accent-hover": "#2496fb",
  "accent-soft": "rgba(4, 133, 247, 0.15)",
  "accent-text": "#ffffff",
  success: "#3ddc84",
  "success-soft": "rgba(23, 201, 100, 0.14)",
  warning: "#f5a524",
  "warning-soft": "rgba(245, 165, 36, 0.14)",
  discord: "#5865f2",
  "discord-hover": "#6d78f4",
  "highlight-gradient": "linear-gradient(135deg, #0d1020 0%, #172456 55%, #4259cc 100%)",
  "radius-sm": `${radius.sm}px`,
  radius: `${radius.md}px`,
  "radius-lg": `${radius.lg}px`,
  "radius-xl": `${radius.xl}px`,
  "radius-pill": `${radius.pill}px`,
  focus: "0 0 0 3px rgba(4, 133, 247, 0.45)",
  ease: "cubic-bezier(0.2, 0.8, 0.2, 1)",
};

const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

/** Renders a color set as CSS custom property declarations (`--bm-<name>: <value>;`). */
export function toCssDeclarations(values: Record<string, string>, indent = "  "): string {
  return Object.entries(values)
    .map(([k, v]) => `${indent}--bm-${kebab(k)}: ${v};`)
    .join("\n");
}

/** Light/dark theme stylesheet: follows `prefers-color-scheme`, overridable with `[data-theme]`. */
export function buildThemeCss(): string {
  const shared = toCssDeclarations({
    "radius-sm": `${radius.sm}px`,
    radius: `${radius.md}px`,
    "radius-lg": `${radius.lg}px`,
    "radius-xl": `${radius.xl}px`,
    "radius-pill": `${radius.pill}px`,
    font: `"${fontFamily.sans}", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`,
  });
  const l = toCssDeclarations(light as unknown as Record<string, string>);
  const d = toCssDeclarations(dark as unknown as Record<string, string>);
  const d4 = toCssDeclarations(dark as unknown as Record<string, string>, "    ");
  return [
    `:root {\n${shared}\n${l}\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {\n${d4}\n  }\n}`,
    `:root[data-theme="dark"] {\n${d}\n}`,
    "",
  ].join("\n\n");
}

/** Legacy landing-kit stylesheet (dark only). */
export function buildLegacyCss(): string {
  return `:root {\n${toCssDeclarations(legacy)}\n}\n`;
}
