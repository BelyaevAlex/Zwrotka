import React from "react";
import { View } from "react-native";
import { Icon, type IconName } from "./icons";
import { useTheme } from "./theme";
import { toneColors, type Tone } from "./tones";

export interface IconTileProps {
  icon: IconName;
  tone: Tone;
  size?: number;
  /** Solid tiles use the tone color as background (settings rows); soft tiles use the tinted background. */
  solid?: boolean;
  round?: boolean;
}

export function IconTile({ icon, tone, size = 28, solid, round }: IconTileProps) {
  const { colors, radius } = useTheme();
  const c = toneColors(colors, tone);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: round ? size / 2 : radius.sm,
        backgroundColor: solid ? c.fg : c.bg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={icon} size={size * 0.55} color={solid ? "#ffffff" : c.fg} />
    </View>
  );
}
