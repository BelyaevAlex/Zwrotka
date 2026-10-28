import { Text, useTheme } from "@bottlemap/ui-native";
import React, { type ReactNode } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TAB_BAR_HEIGHT } from "./layout";

export interface ScreenProps {
  title?: string;
  headerRight?: ReactNode;
  children: ReactNode;
  /** Leaves room for the floating tab bar. */
  withTabBar?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Rendered edge-to-edge above the padded content (e.g. the rewards hero). */
  hero?: ReactNode;
}

export function Screen({
  title,
  headerRight,
  children,
  withTabBar,
  refreshing,
  onRefresh,
  hero,
}: ScreenProps) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{
        paddingTop: hero ? 0 : insets.top + spacing.sm,
        paddingBottom: (withTabBar ? TAB_BAR_HEIGHT : 0) + insets.bottom + spacing.xl,
      }}
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.muted} />
        ) : undefined
      }
    >
      {hero}
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.xl }}>
        {title ? (
          <View style={styles.header}>
            <Text variant="display" accessibilityRole="header">
              {title}
            </Text>
            {headerRight}
          </View>
        ) : null}
        {children}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
});
