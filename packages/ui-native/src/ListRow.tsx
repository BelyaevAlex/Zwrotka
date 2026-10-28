import React, { type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Card } from "./Card";
import { Text } from "./Text";

export interface ListRowProps {
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  /** Right column: primary value (e.g. "2 min") above an accessory (e.g. a StatusBadge). */
  value?: string;
  accessory?: ReactNode;
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}

/** Store row in the map bottom sheet / favourites list. */
export function ListRow({
  leading,
  title,
  subtitle,
  value,
  accessory,
  selected,
  onPress,
  accessibilityLabel,
}: ListRowProps) {
  return (
    <Card
      onPress={onPress}
      selected={selected}
      padded={false}
      accessibilityLabel={accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(", ")}
      style={selected ? null : styles.unselected}
    >
      <View style={styles.row}>
        {leading}
        <View style={styles.main}>
          <Text variant="headline" numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="footnote" color="muted" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <View style={styles.trailing}>
          {value ? <Text variant="headline">{value}</Text> : null}
          {accessory}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  unselected: { borderColor: "transparent", backgroundColor: "transparent" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12 },
  main: { flex: 1, gap: 2 },
  trailing: { alignItems: "flex-end", gap: 4 },
});
