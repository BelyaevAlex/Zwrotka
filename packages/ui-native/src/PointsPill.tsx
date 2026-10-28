import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "./icons";
import { Text } from "./Text";
import { useTheme } from "./theme";

export interface PointsPillProps {
  /** Already formatted label, e.g. "1 240 pkt" or "+10 pkt". */
  label: string;
  onPress?: () => void;
  /** "floating" = white pill with gift icon (map); "soft" = tinted pill (report screen). */
  variant?: "floating" | "soft";
}

export function PointsPill({ label, onPress, variant = "floating" }: PointsPillProps) {
  const { colors, radius } = useTheme();
  const soft = variant === "soft";
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={!onPress}
      style={[
        styles.pill,
        {
          borderRadius: radius.pill,
          backgroundColor: soft ? colors.accentSoft : colors.surface,
          paddingLeft: soft ? 10 : 4,
        },
        soft ? null : styles.shadow,
      ]}
    >
      {soft ? null : (
        <View style={[styles.icon, { backgroundColor: colors.accent }]}>
          <Icon name="gift" size={14} color={colors.accentText} />
        </View>
      )}
      <Text variant={soft ? "caption" : "footnote"} weight="bold" tint={soft ? colors.accent : colors.text}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4, paddingRight: 12 },
  icon: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  shadow: {
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});
