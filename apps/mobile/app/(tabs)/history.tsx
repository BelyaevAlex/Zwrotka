import { Card, SectionHeader, Text, useTheme } from "@bottlemap/ui-native";
import { router } from "expo-router";
import React from "react";
import { StyleSheet, View } from "react-native";
import { useFavourites, usePoints } from "../../src/api/queries";
import { useStatusFeed } from "../../src/api/statusFeed";
import { Screen } from "../../src/components/Screen";
import { Empty, ErrorState, Loading } from "../../src/components/States";
import { StoreRow } from "../../src/components/StoreRow";
import { formatNumber } from "../../src/lib/format";
import { plural } from "../../src/lib/time";

/**
 * "Historia": the user's activity summary and favourite machines with live status.
 * (The API has no per-user report list yet; see report to the team.)
 */
export default function HistoryScreen() {
  const { spacing } = useTheme();
  const points = usePoints();
  const favourites = useFavourites();
  const { feed } = useStatusFeed();
  const p = points.data;

  return (
    <Screen
      title="Historia"
      withTabBar
      refreshing={points.isRefetching || favourites.isRefetching}
      onRefresh={() => {
        void points.refetch();
        void favourites.refetch();
      }}
    >
      <View>
        <SectionHeader title="Twoja aktywność" />
        {p ? (
          <View style={styles.tiles}>
            <Stat
              value={formatNumber(p.stats.reports)}
              label={plural(p.stats.reports, "zgłoszenie", "zgłoszenia", "zgłoszeń")}
            />
            <Stat value={formatNumber(p.pending)} label="pkt oczekujących" />
            <Stat value={formatNumber(p.lifetime)} label="pkt łącznie" />
          </View>
        ) : points.isError ? (
          <ErrorState onRetry={() => void points.refetch()} />
        ) : (
          <Loading />
        )}
      </View>

      <View>
        <SectionHeader
          title="Ulubione automaty"
          trailing={favourites.data ? String(favourites.data.length) : undefined}
        />
        {favourites.isLoading ? (
          <Loading />
        ) : favourites.isError ? (
          <ErrorState onRetry={() => void favourites.refetch()} />
        ) : (favourites.data?.length ?? 0) === 0 ? (
          <Empty message="Dodaj automat do ulubionych gwiazdką na ekranie szczegółów, aby śledzić jego status i dostawać alerty o awariach." />
        ) : (
          <View style={{ gap: spacing.xs }}>
            {favourites.data!.map((s) => (
              <StoreRow key={s.id} store={s} feed={feed} onPress={() => router.push(`/store/${s.id}`)} />
            ))}
          </View>
        )}
      </View>
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <Card style={{ flex: 1, padding: 12 }}>
      <Text variant="title3" weight="bold">
        {value}
      </Text>
      <Text variant="caption" color="muted">
        {label}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: "row", gap: 8 },
});
