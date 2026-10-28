import React, { type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "./Text";
import { useTheme } from "./theme";

export interface SectionHeaderProps {
  title: string;
  /** Optional right-hand text ("12 zgłoszeń") or link ("Wszystkie"). */
  trailing?: string;
  onTrailingPress?: () => void;
}

export function SectionHeader({ title, trailing, onTrailingPress }: SectionHeaderProps) {
  return (
    <View style={styles.header}>
      <Text variant="callout">{title}</Text>
      {trailing ? (
        onTrailingPress ? (
          <Pressable accessibilityRole="link" onPress={onTrailingPress} hitSlop={8}>
            <Text variant="footnote" color="accent" weight="semibold">
              {trailing}
            </Text>
          </Pressable>
        ) : (
          <Text variant="footnote" color="muted">
            {trailing}
          </Text>
        )
      ) : null}
    </View>
  );
}

/** Grouped settings container (rounded, rows separated by hairlines). */
export function Group({ children }: { children: ReactNode }) {
  const { colors, radius } = useTheme();
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        overflow: "hidden",
      }}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginBottom: 10,
  },
});
