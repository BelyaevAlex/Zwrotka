import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, type IconName } from "./icons";
import { IconTile } from "./IconTile";
import { Text } from "./Text";
import { useTheme } from "./theme";
import { toneColors, type Tone } from "./tones";

export interface RadioCardProps {
  title: string;
  description?: string;
  icon: IconName;
  tone: Tone;
  selected: boolean;
  onPress: () => void;
}

/** Selectable card used for report kinds (Działa / Pełny / Awaria / Kolejka). */
export function RadioCard({ title, description, icon, tone, selected, onPress }: RadioCardProps) {
  const { colors, radius, spacing } = useTheme();
  const c = toneColors(colors, tone);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={description ? `${title}. ${description}` : title}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          borderRadius: radius.lg,
          padding: spacing.lg,
          backgroundColor: selected ? c.bg : colors.surface,
          borderColor: selected ? c.fg : colors.border,
          borderWidth: selected ? 2 : 1,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <IconTile icon={icon} tone={tone} size={40} round />
      <View style={styles.main}>
        <Text variant="headline">{title}</Text>
        {description ? (
          <Text variant="footnote" color="muted">
            {description}
          </Text>
        ) : null}
      </View>
      <View
        style={[
          styles.radio,
          {
            borderColor: selected ? c.fg : colors.borderStrong,
            backgroundColor: selected ? c.fg : "transparent",
          },
        ]}
      >
        {selected ? <Icon name="check" size={14} color="#ffffff" strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 12 },
  main: { flex: 1, gap: 2 },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
