import { Text, useTheme } from "@bottlemap/ui-native";
import React from "react";
import { View } from "react-native";
import { initials } from "../lib/format";

export function Avatar({ name, size = 48 }: { name: string | null | undefined; size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.success,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text variant={size > 40 ? "title3" : "headline"} weight="bold" tint="#ffffff">
        {initials(name)}
      </Text>
    </View>
  );
}
