import type { StoreSummary } from "@bottlemap/contracts";
import {
  Button,
  Chip,
  Icon,
  IconButton,
  PointsPill,
  Sheet,
  SheetScrollView,
  Text,
  useTheme,
} from "@bottlemap/ui-native";
import { router } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNearbyStores, usePoints, useStore } from "../../src/api/queries";
import { useStatusFeed } from "../../src/api/statusFeed";
import { TAB_BAR_HEIGHT } from "../../src/components/layout";
import { Empty, ErrorState, Loading } from "../../src/components/States";
import { StoreMap, type MapSelection, type StoreMapHandle } from "../../src/components/StoreMap";
import { StoreRow, storeWalkMin } from "../../src/components/StoreRow";
import { config } from "../../src/config";
import { openWalkingDirections } from "../../src/directions";
import { useDeviceLocation } from "../../src/hooks/useLocation";
import { FILTERS, matchesFilters, toggleFilter, type FilterKey } from "../../src/lib/filters";
import { formatPoints } from "../../src/lib/format";
import { useDefaultFilter } from "../../src/preferences";

const CONTROLS_HEIGHT = 108;

export default function MapScreen() {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const map = useRef<StoreMapHandle>(null);
  const { location, permission, refresh } = useDeviceLocation();
  const [defaultFilter, , prefsLoaded] = useDefaultFilter();
  const [filters, setFilters] = useState<FilterKey[]>([]);
  const [selected, setSelected] = useState<MapSelection | null>(null);
  const appliedDefault = useRef(false);

  useEffect(() => {
    if (prefsLoaded && !appliedDefault.current) {
      appliedDefault.current = true;
      if (defaultFilter) setFilters([defaultFilter]);
    }
  }, [prefsLoaded, defaultFilter]);

  const center = location ?? (permission === "denied" ? config.defaultCenter : null);
  const { feed } = useStatusFeed();
  const nearby = useNearbyStores(center, filters);
  const points = usePoints();

  // The polled feed is fresher than the list: re-apply the filters client-side.
  const stores = useMemo(
    () => (nearby.data ?? []).filter((s) => matchesFilters(s, filters, feed)),
    [nearby.data, filters, feed],
  );

  // A store tapped on the map may lie outside the nearest-10 list: fetch it and pin it on top.
  const inList = selected ? stores.find((s) => s.id === selected.storeId) : undefined;
  const tapped = useStore(selected && !inList ? selected.storeId : undefined);
  const pinned: StoreSummary | undefined = selected && !inList ? tapped.data : undefined;
  const rows = useMemo(() => (pinned ? [pinned, ...stores] : stores), [pinned, stores]);
  const target: StoreSummary | undefined = inList ?? pinned ?? stores[0];

  const selectStore = (s: StoreSummary) => {
    setSelected({
      storeId: s.id,
      machineId: s.machines[0]?.id,
      location: s.location,
      walkMin: storeWalkMin(s),
    });
    map.current?.flyTo(s.location, 16);
  };

  // Float the filter chips and locate button just above the sheet (mockup), following its drag.
  const sheetTop = useSharedValue(0);
  const controlsStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetTop.value - CONTROLS_HEIGHT }],
  }));

  const bottomInset = TAB_BAR_HEIGHT + insets.bottom;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StoreMap
        ref={map}
        initialCenter={center ?? config.defaultCenter}
        feed={feed}
        filters={filters}
        selected={selected ?? (target ? toSelection(target) : null)}
        showUser={permission === "granted"}
        onSelect={(s) => {
          const store = stores.find((x) => x.id === s.storeId);
          setSelected(store ? toSelection(store) : s);
        }}
      />

      <View style={[styles.top, { top: insets.top + spacing.sm, paddingHorizontal: spacing.lg }]}>
        <PointsPill
          label={points.data ? formatPoints(points.data.balance) : "— pkt"}
          onPress={() => router.navigate("/rewards")}
        />
      </View>

      <Animated.View style={[styles.controls, controlsStyle]} pointerEvents="box-none">
        <View style={[styles.locateRow, { paddingHorizontal: spacing.lg }]} pointerEvents="box-none">
          <IconButton
            icon="locate"
            accessibilityLabel="Pokaż moją lokalizację"
            onPress={() => {
              if (location) map.current?.flyTo(location, 15);
              else void refresh();
            }}
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: 4 }}
        >
          {FILTERS.map((f) => (
            <Chip
              key={f.key}
              label={f.label}
              icon={f.key === "works_now" ? undefined : f.icon}
              selected={filters.includes(f.key)}
              onPress={() => setFilters((prev) => toggleFilter(prev, f.key))}
            />
          ))}
        </ScrollView>
      </Animated.View>

      <Sheet snapPoints={["40%", "88%"]} bottomInset={bottomInset} animatedPosition={sheetTop}>
        <SheetScrollView
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: 6 }}
        >
          <Pressable
            accessibilityRole="search"
            accessibilityLabel="Dokąd z butelkami? Wyszukaj sklep"
            onPress={() => router.push("/search")}
            style={[styles.search, { backgroundColor: colors.surface2, borderRadius: 999, marginBottom: 8 }]}
          >
            <Icon name="search" size={18} color={colors.muted} />
            <Text variant="body" color="muted">
              Dokąd z butelkami?
            </Text>
          </Pressable>

          {permission === "denied" ? (
            <Text variant="footnote" color="muted" style={{ marginBottom: 4 }}>
              Brak dostępu do lokalizacji — pokazujemy automaty w centrum Łodzi.
            </Text>
          ) : null}

          {!center || (nearby.isLoading && !nearby.data) ? (
            <Loading />
          ) : nearby.isError && !nearby.data ? (
            <ErrorState onRetry={() => void nearby.refetch()} />
          ) : rows.length === 0 ? (
            <Empty message="Brak automatów spełniających wybrane filtry w pobliżu." />
          ) : (
            rows.map((s) => (
              <StoreRow
                key={s.id}
                store={s}
                feed={feed}
                selected={s.id === target?.id}
                onPress={() => (s.id === target?.id ? router.push(`/store/${s.id}`) : selectStore(s))}
              />
            ))
          )}

          {target ? (
            <View style={{ gap: 8, marginTop: 8 }}>
              <Button
                label="Prowadź do automatu"
                icon="navigate"
                onPress={() => void openWalkingDirections(target.location, target.name)}
                accessibilityHint={`Otwiera trasę pieszą do ${target.name} w aplikacji map`}
              />
              <Button
                label="Szczegóły automatu"
                variant="ghost"
                size="sm"
                onPress={() => router.push(`/store/${target.id}`)}
              />
            </View>
          ) : null}
        </SheetScrollView>
      </Sheet>
    </View>
  );
}

function toSelection(s: StoreSummary): MapSelection {
  return { storeId: s.id, machineId: s.machines[0]?.id, location: s.location, walkMin: storeWalkMin(s) };
}

const styles = StyleSheet.create({
  top: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "flex-end" },
  controls: { position: "absolute", left: 0, right: 0, top: 0, height: CONTROLS_HEIGHT, gap: 12 },
  locateRow: { flexDirection: "row", justifyContent: "flex-end" },
  search: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, height: 48 },
});
