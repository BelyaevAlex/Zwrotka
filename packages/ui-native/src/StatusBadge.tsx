import React from "react";
import { View } from "react-native";
import { Text } from "./Text";
import { useTheme } from "./theme";
import { toneColors, type Tone } from "./tones";

export interface StatusBadgeProps {
  label: string;
  tone: Tone;
}

/** Small pill with a status label ("Działa", "Pełny", "brak danych"). */
export function StatusBadge({ label, tone }: StatusBadgeProps) {
  const { colors, radius } = useTheme();
  const c = toneColors(colors, tone);
  return (
    <View
      accessibilityRole="text"
      style={{
        backgroundColor: c.bg,
        borderRadius: radius.pill,
        paddingHorizontal: 8,
        paddingVertical: 2,
        alignSelf: "flex-end",
      }}
    >
      <Text variant="caption" weight="semibold" tint={c.fg}>
        {label}
      </Text>
    </View>
  );
}
