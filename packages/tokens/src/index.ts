/**
 * Zwrotka (BottleMap) design tokens — single source of truth for web (CSS variables)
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
  sans: "Figtree",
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
  /** Text on successSoft (status badges); darker than `success` for contrast. */
  successText: string;
  warning: string;
  warningSoft: string;
  /** Text on warningSoft (status badges); darker than `warning` for contrast. */
  warningText: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  teal: string;
  idle: string;
  /** Zwrotka secondary brand colour (highlights, "+10 pkt" chips) and the text drawn on it. */
  lime: string;
  limeText: string;
}

/** Zwrotka palette, light mode (Figma "Kaucja / Kolory" + "Zwrotka / Marka", mode Jasny). */
export const light: ColorTokens = {
  bg: "#f4f4f7",
  surface: "#ffffff",
  surface2: "#f4f4f7",
  border: "#e5e5ea",
  borderStrong: "#c9c8d6",
  text: "#0c0b31",
  text2: "#2c2b45",
  muted: "#6b6a80",
  subtle: "#8e8da0",
  accent: "#3a36e8",
  accentHover: "#2f2bc9",
  accentSoft: "#ecebff",
  accentText: "#ffffff",
  hero: "#0c0b31",
  heroText: "#ffffff",
  success: "#12a150",
  successSoft: "#e2f6ec",
  successText: "#00774b",
  warning: "#f59e0b",
  warningSoft: "#fff3d6",
  warningText: "#b45309",
  danger: "#e5484d",
  dangerSoft: "#ffe5ea",
  info: "#6e56cf",
  infoSoft: "#eeebff",
  teal: "#12a594",
  idle: "#a1a1aa",
  lime: "#c8f04a",
  limeText: "#0c0b31",
};

/** Zwrotka palette, dark mode (same Figma collections, mode Ciemny). */
export const dark: ColorTokens = {
  bg: "#000000",
  surface: "#1c1c1e",
  surface2: "#2c2c2e",
  border: "#38383a",
  borderStrong: "#545458",
  text: "#f5f5f7",
  text2: "#d4d4d8",
  muted: "#a1a1aa",
  subtle: "#6e6e78",
  accent: "#8b88ff",
  accentHover: "#a3a1ff",
  accentSoft: "#1e1c4a",
  accentText: "#0c0b31",
  hero: "#1c1c1e",
  heroText: "#f5f5f7",
  success: "#22c55e",
  successSoft: "#123a26",
  successText: "#00b472",
  warning: "#f5b544",
  warningSoft: "#3b2f11",
  warningText: "#f5b544",
  danger: "#ff6369",
  dangerSoft: "#3b111a",
  info: "#8e7cf0",
  infoSoft: "#19113b",
  teal: "#2ec4b2",
  idle: "#6e6e78",
  lime: "#c8f04a",
  limeText: "#0c0b31",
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
