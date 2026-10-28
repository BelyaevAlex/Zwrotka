import { Button, Text, useTheme } from "@bottlemap/ui-native";
import React from "react";
import { ActivityIndicator, View } from "react-native";

export function Loading({ label = "Ładowanie…" }: { label?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ padding: 24, alignItems: "center", gap: 8 }} accessibilityLabel={label}>
      <ActivityIndicator color={colors.muted} />
    </View>
  );
}

export function ErrorState({
  message = "Nie udało się pobrać danych.",
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <View style={{ padding: 16, alignItems: "center", gap: 12 }}>
      <Text variant="footnote" color="muted" style={{ textAlign: "center" }}>
        {message}
      </Text>
      {onRetry ? <Button label="Spróbuj ponownie" variant="secondary" size="sm" onPress={onRetry} /> : null}
    </View>
  );
}

export function Empty({ message }: { message: string }) {
  return (
    <View style={{ padding: 16 }}>
      <Text variant="footnote" color="muted" style={{ textAlign: "center" }}>
        {message}
      </Text>
    </View>
  );
}
