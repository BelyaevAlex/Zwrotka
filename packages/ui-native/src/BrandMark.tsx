import React from "react";
import { View } from "react-native";
import { Text } from "./Text";
import { useTheme } from "./theme";

export interface BrandMarkProps {
  /** Brand name rendered as plain text (no logo artwork). */
  label?: string;
  size?: number;
  /** "tile" = rounded square used in list rows; "inline" = text only. */
  variant?: "tile" | "inline";
}

export function BrandMark({ label = "żabka", size = 40, variant = "tile" }: BrandMarkProps) {
  const { colors, radius } = useTheme();
  if (variant === "inline") {
    return (
      <Text variant="footnote" weight="bold" color="text" style={{ letterSpacing: -0.3 }}>
        {label}
      </Text>
    );
  }
  return (
    <View
      accessibilityLabel={label}
      style={{
        width: size,
        height: size,
        borderRadius: radius.md,
        backgroundColor: colors.accentSoft,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text variant="caption" weight="bold" color="accent" style={{ letterSpacing: -0.3 }}>
        {label}
      </Text>
    </View>
  );
}
