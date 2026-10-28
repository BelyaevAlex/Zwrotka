import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildLegacyCss, buildThemeCss, dark, light, themes } from "./index";

const parseVars = (css: string) =>
  Object.fromEntries([...css.matchAll(/--bm-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]!.trim()]));

describe("tokens", () => {
  it("light and dark sets define the same keys", () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });

  it("theme css follows prefers-color-scheme and data-theme", () => {
    const css = buildThemeCss();
    expect(css).toContain("@media (prefers-color-scheme: dark)");
    expect(css).toContain(':root[data-theme="dark"]');
    expect(css).toContain(`--bm-accent: ${light.accent};`);
    expect(css).toContain(`--bm-accent-soft: ${dark.accentSoft};`);
  });

  it("exposes typed RN theme objects", () => {
    expect(themes.dark.colors.accent).toBe(dark.accent);
    expect(themes.light.radius.md).toBe(12);
  });

  it("legacy set reproduces the original @bottlemap/ui :root tokens exactly", () => {
    const original = readFileSync(new URL("../legacy-baseline.css", import.meta.url), "utf8");
    expect(parseVars(buildLegacyCss())).toEqual(parseVars(original));
  });
});
