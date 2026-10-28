import type { ColorTokens } from "@bottlemap/tokens";

/** Semantic tones shared by badges, icons, radio cards and chart bars. */
export type Tone = "success" | "warning" | "danger" | "info" | "teal" | "neutral" | "accent";

export interface ToneColors {
  fg: string;
  bg: string;
}

/** Resolves a tone to a foreground + soft background pair from the active palette. */
export function toneColors(colors: ColorTokens, tone: Tone): ToneColors {
  switch (tone) {
    case "success":
      return { fg: colors.success, bg: colors.successSoft };
    case "warning":
      return { fg: colors.warning, bg: colors.warningSoft };
    case "danger":
      return { fg: colors.danger, bg: colors.dangerSoft };
    case "info":
      return { fg: colors.info, bg: colors.infoSoft };
    case "teal":
      return { fg: colors.teal, bg: colors.accentSoft };
    case "accent":
      return { fg: colors.accent, bg: colors.accentSoft };
    case "neutral":
      return { fg: colors.muted, bg: colors.surface2 };
  }
}
