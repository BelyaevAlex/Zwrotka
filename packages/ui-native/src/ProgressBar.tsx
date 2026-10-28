import React from "react";
import { View } from "react-native";
import { useTheme } from "./theme";

export interface ProgressBarProps {
  /** 0–1 */
  value: number;
  color?: string;
  trackColor?: string;
  height?: number;
  accessibilityLabel?: string;
}

export function ProgressBar({ value, color, trackColor, height = 8, accessibilityLabel }: ProgressBarProps) {
  const { colors, radius } = useTheme();
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ height, borderRadius: radius.pill, backgroundColor: trackColor ?? colors.surface2 }}
    >
      <View
        style={{
          width: `${pct}%`,
          height,
          borderRadius: radius.pill,
          backgroundColor: color ?? colors.accent,
        }}
      />
    </View>
  );
}
