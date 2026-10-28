import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, type IconName } from "./icons";
import { Text } from "./Text";
import { useTheme } from "./theme";

export interface TabBarItem {
  key: string;
  label: string;
  icon: IconName;
}

export interface TabBarProps {
  items: TabBarItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  /** Separate round search button on the right, as in the mockups. */
  onSearch?: () => void;
  /** Safe-area bottom inset supplied by the app. */
  bottomInset?: number;
}

/** Floating pill tab bar (Mapa, Nagrody, Historia, Konto) with a detached search button. */
export function TabBar({ items, activeKey, onSelect, onSearch, bottomInset = 0 }: TabBarProps) {
  const { colors, radius, spacing } = useTheme();
  return (
    <View
      style={[
        styles.wrap,
        { paddingBottom: Math.max(bottomInset, spacing.md), paddingHorizontal: spacing.lg },
      ]}
      pointerEvents="box-none"
    >
      <View
        accessibilityRole="tablist"
        style={[
          styles.bar,
          styles.shadow,
          { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.pill },
        ]}
      >
        {items.map((item) => {
          const active = item.key === activeKey;
          const fg = active ? colors.accent : colors.text2;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
              onPress={() => onSelect(item.key)}
              style={[
                styles.tab,
                { borderRadius: radius.pill, backgroundColor: active ? colors.accentSoft : "transparent" },
              ]}
            >
              <Icon name={item.icon} size={20} color={fg} />
              <Text variant="caption" tint={fg} style={styles.label}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {onSearch ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Szukaj"
          onPress={onSearch}
          style={[
            styles.search,
            styles.shadow,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Icon name="search" size={22} color={colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 8 },
  bar: {
    flex: 1,
    flexDirection: "row",
    padding: 4,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 6, gap: 2 },
  label: { fontSize: 10 },
  search: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  shadow: {
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
