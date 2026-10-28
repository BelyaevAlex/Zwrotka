import { Icon, IconButton, Text, useTheme } from "@bottlemap/ui-native";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { FlatList, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStoreSearch } from "../src/api/queries";
import { useStatusFeed } from "../src/api/statusFeed";
import { Empty, ErrorState, Loading } from "../src/components/States";
import { StoreRow } from "../src/components/StoreRow";
import { useDeviceLocation } from "../src/hooks/useLocation";

/** "Dokąd z butelkami?" — search stores by street or address. */
export default function SearchScreen() {
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const { location } = useDeviceLocation();
  const { feed } = useStatusFeed();
  const results = useStoreSearch(query, location);

  useEffect(() => {
    const t = setTimeout(() => setQuery(text), 250);
    return () => clearTimeout(t);
  }, [text]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.bg,
        paddingTop: insets.top > 30 ? spacing.lg : insets.top + spacing.lg,
      }}
    >
      <View style={[styles.bar, { paddingHorizontal: spacing.lg }]}>
        <View style={[styles.input, { backgroundColor: colors.surface2, borderRadius: radius.pill }]}>
          <Icon name="search" size={18} color={colors.muted} />
          <TextInput
            autoFocus
            value={text}
            onChangeText={setText}
            placeholder="Dokąd z butelkami?"
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            accessibilityLabel="Szukaj ulicy lub adresu"
            style={{ flex: 1, color: colors.text, fontSize: 15 }}
          />
        </View>
        <IconButton
          icon="close"
          accessibilityLabel="Zamknij wyszukiwanie"
          size={40}
          onPress={() => router.back()}
        />
      </View>

      <FlatList
        data={query.trim().length >= 2 ? (results.data ?? []) : []}
        keyExtractor={(s) => s.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.xs }}
        renderItem={({ item }) => (
          <StoreRow store={item} feed={feed} onPress={() => router.replace(`/store/${item.id}`)} />
        )}
        ListEmptyComponent={
          query.trim().length < 2 ? (
            <Text variant="footnote" color="muted" style={{ textAlign: "center", padding: 16 }}>
              Wpisz nazwę ulicy, np. „Piotrkowska”.
            </Text>
          ) : results.isLoading ? (
            <Loading />
          ) : results.isError ? (
            <ErrorState onRetry={() => void results.refetch()} />
          ) : (
            <Empty message="Nie znaleźliśmy sklepu pod tym adresem." />
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: 12 },
  input: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, height: 48 },
});
