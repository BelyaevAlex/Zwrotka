import React, { type ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "./theme";

export interface CardProps {
  children: ReactNode;
  onPress?: () => void;
  /** Highlighted (selected) cards get an accent border, like the selected store in the list. */
  selected?: boolean;
  /** Background: plain surface, the soft surface2, or the dark hero color. */
  tone?: "surface" | "muted" | "hero" | "accentSoft";
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function Card({
  children,
  onPress,
  selected,
  tone = "surface",
  padded = true,
  style,
  accessibilityLabel,
}: CardProps) {
  const { colors, radius, spacing } = useTheme();
  const bg =
    tone === "hero"
      ? colors.hero
      : tone === "muted"
        ? colors.surface2
        : tone === "accentSoft"
          ? colors.accentSoft
          : colors.surface;
  const base: ViewStyle = {
    backgroundColor: bg,
    borderRadius: radius.lg,
    borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
    borderColor: selected ? colors.accent : colors.border,
    padding: padded ? spacing.lg : 0,
    overflow: "hidden",
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [base, { opacity: pressed ? 0.85 : 1 }, style]}
    >
      {children}
    </Pressable>
  );
}
