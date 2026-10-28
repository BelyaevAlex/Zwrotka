import React, { type ReactNode } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { Icon, type IconName } from "./icons";
import { IconTile } from "./IconTile";
import { Text } from "./Text";
import { useTheme } from "./theme";
import type { Tone } from "./tones";

interface RowBase {
  icon: IconName;
  tone: Tone;
  title: string;
  /** Hides the bottom separator on the last row of a group. */
  last?: boolean;
}

function RowFrame({ icon, tone, title, last, children }: RowBase & { children: ReactNode }) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={[
        styles.row,
        {
          paddingHorizontal: spacing.lg,
          borderBottomColor: colors.border,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      <IconTile icon={icon} tone={tone} solid />
      <Text variant="body" style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export interface SwitchRowProps extends RowBase {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
}

/** Settings row with a toggle ("Awaria w ulubionych"). */
export function SwitchRow({ value, onValueChange, disabled, ...base }: SwitchRowProps) {
  const { colors } = useTheme();
  return (
    <RowFrame {...base}>
      <Switch
        accessibilityLabel={base.title}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: colors.surface2, true: colors.accent }}
        thumbColor="#ffffff"
        ios_backgroundColor={colors.surface2}
      />
    </RowFrame>
  );
}

export interface NavRowProps extends RowBase {
  value?: string;
  onPress?: () => void;
}

/** Settings row with a trailing value and chevron ("Domyślny filtr · Działa teraz ›"). */
export function NavRow({ value, onPress, ...base }: NavRowProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${base.title}: ${value}` : base.title}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <RowFrame {...base}>
        {value ? (
          <Text variant="footnote" color="muted">
            {value}
          </Text>
        ) : null}
        <Icon name="chevronRight" size={16} color={colors.subtle} />
      </RowFrame>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 },
  title: { flex: 1 },
});
