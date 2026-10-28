import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Icon, type IconName } from "./icons";
import { Text } from "./Text";
import { useTheme } from "./theme";

export type ButtonVariant = "primary" | "secondary" | "ghost";

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  size?: "md" | "sm";
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  disabled,
  loading,
  size = "md",
  style,
  accessibilityHint,
}: ButtonProps) {
  const { colors, radius, spacing } = useTheme();
  const fg =
    variant === "primary" ? colors.accentText : variant === "secondary" ? colors.text : colors.accent;
  const bg =
    variant === "primary" ? colors.accent : variant === "secondary" ? colors.surface2 : "transparent";
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: pressed && variant === "primary" ? colors.accentHover : bg,
          borderRadius: radius.pill,
          paddingHorizontal: size === "md" ? spacing.xl : spacing.md,
          minHeight: size === "md" ? 52 : 32,
          opacity: disabled ? 0.5 : pressed && variant !== "primary" ? 0.7 : 1,
        },
        style,
      ]}
    >
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator color={fg} size="small" />
        ) : icon ? (
          <Icon name={icon} size={size === "md" ? 18 : 14} color={fg} />
        ) : null}
        <Text variant={size === "md" ? "headline" : "caption"} tint={fg} weight="semibold">
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

export interface IconButtonProps {
  icon: IconName;
  onPress?: () => void;
  accessibilityLabel: string;
  size?: number;
  active?: boolean;
}

/** Round floating button (map controls, header actions). */
export function IconButton({ icon, onPress, accessibilityLabel, size = 44, active }: IconButtonProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.round,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Icon
        name={icon}
        size={size * 0.45}
        color={active ? colors.warning : colors.text}
        fill={active ? colors.warning : "none"}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  round: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});
