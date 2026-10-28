import { themes } from "@bottlemap/tokens";
import { describe, expect, it } from "vitest";
import { resolveTheme } from "./resolveTheme";
import { toneColors } from "./tones";

describe("toneColors", () => {
  it("maps semantic tones to palette entries", () => {
    expect(toneColors(themes.light.colors, "danger")).toEqual({
      fg: themes.light.colors.danger,
      bg: themes.light.colors.dangerSoft,
    });
    expect(toneColors(themes.dark.colors, "neutral").bg).toBe(themes.dark.colors.surface2);
  });
});

describe("resolveTheme", () => {
  it("follows the system scheme and defaults to light", () => {
    expect(resolveTheme("dark").name).toBe("dark");
    expect(resolveTheme("light").name).toBe("light");
    expect(resolveTheme(null).name).toBe("light");
    expect(resolveTheme(undefined).name).toBe("light");
  });
});
