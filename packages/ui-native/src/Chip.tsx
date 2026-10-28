import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, type IconName } from "./icons";
import { Text } from "./Text";
import { useTheme } from "./theme";

export interface ChipProps {
  label: string;
  selected?: boolean;
  icon?: IconName;
  onPress?: () => void;
}

/** Filter chip ("Działa teraz", "Puszki", …). Selected chips are inverted (text color background). */
export function Chip({ label, selected, icon, onPress }: ChipProps) {
  const { colors, radius, spacing } = useTheme();
  const fg = selected ? colors.bg : colors.text;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? colors.text : colors.surface,
          borderColor: selected ? colors.text : colors.border,
          borderRadius: radius.pill,
          paddingHorizontal: spacing.md,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <View style={styles.row}>
        {icon ? <Icon name={icon} size={14} color={fg} /> : null}
        <Text variant="footnote" weight="semibold" tint={fg}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 36,
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
});
