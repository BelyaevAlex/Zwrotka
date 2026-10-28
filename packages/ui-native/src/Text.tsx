import type { Theme } from "@bottlemap/tokens";
import React from "react";
import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from "react-native";
import { useTheme } from "./theme";

export type TextVariant =
  "display" | "title1" | "title2" | "title3" | "headline" | "body" | "callout" | "footnote" | "caption";

export type TextColor =
  "text" | "text2" | "muted" | "subtle" | "accent" | "heroText" | "accentText" | "danger";

function variantStyle(theme: Theme, variant: TextVariant): TextStyle {
  const { fontSize: f, fontWeight: w } = theme;
  switch (variant) {
    case "display":
      return { fontSize: f.display, fontWeight: w.bold, letterSpacing: -0.6 };
    case "title1":
      return { fontSize: f.title1, fontWeight: w.bold, letterSpacing: -0.4 };
    case "title2":
      return { fontSize: f.title2, fontWeight: w.bold, letterSpacing: -0.3 };
    case "title3":
      return { fontSize: f.title3, fontWeight: w.semibold };
    case "headline":
      return { fontSize: f.body, fontWeight: w.semibold };
    case "callout":
      return { fontSize: f.callout, fontWeight: w.semibold };
    case "body":
      return { fontSize: f.body, fontWeight: w.regular };
    case "footnote":
      return { fontSize: f.footnote, fontWeight: w.regular };
    case "caption":
      return { fontSize: f.caption, fontWeight: w.medium };
  }
}

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  color?: TextColor;
  /** Overrides `color` with an arbitrary value (e.g. a tone color). */
  tint?: string;
  weight?: keyof Theme["fontWeight"];
}

export function Text({ variant = "body", color = "text", tint, weight, style, ...rest }: TextProps) {
  const theme = useTheme();
  return (
    <RNText
      {...rest}
      style={[
        variantStyle(theme, variant),
        { color: tint ?? theme.colors[color] },
        weight ? { fontWeight: theme.fontWeight[weight] } : null,
        style,
      ]}
    />
  );
}
