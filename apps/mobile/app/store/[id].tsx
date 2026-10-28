import type { ContainerType, DisplayStatus } from "@bottlemap/contracts";
import { distanceM, walkMinutes } from "@bottlemap/domain";
import {
  BarChart24h,
  BrandMark,
  Button,
  Card,
  Chip,
  Icon,
  IconButton,
  IconTile,
  SectionHeader,
  StatusBadge,
  Text,
  toneColors,
  useTheme,
} from "@bottlemap/ui-native";
import { router, useLocalSearchParams } from "expo-router";
import React, { useMemo, useState } from "react";
import { ScrollView, Share, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  useFavourites,
  useMachineHistory,
  useMachineStatus,
  usePrediction,
  useStore,
  useToggleFavourite,
} from "../../src/api/queries";
import { useMachineEvents } from "../../src/api/sse";
import { ErrorState, Loading } from "../../src/components/States";
import { StoreMap } from "../../src/components/StoreMap";
import { openWalkingDirections } from "../../src/directions";
import { useDeviceLocation } from "../../src/hooks/useLocation";
import { historyBars, historyLabels, reportCountLabel } from "../../src/lib/history";
import { predictionText } from "../../src/lib/prediction";
import { confidenceLabel, fillLabel, statusLabel, statusTone } from "../../src/lib/status";
import { confirmedLabel, openingLabel } from "../../src/lib/time";

const ACCEPTS: { type: ContainerType; label: string; icon: "bottle" | "can" | "glass" }[] = [
  { type: "PET", label: "Butelki PET", icon: "bottle" },
  { type: "CAN", label: "Puszki", icon: "can" },
  { type: "GLASS", label: "Szkło", icon: "glass" },
];

const STATUS_ICON: Record<DisplayStatus, "check" | "full" | "alert" | "help"> = {
  WORKING: "check",
  FULL: "full",
  BROKEN: "alert",
  UNKNOWN: "help",
};

const EMPTY_FEED = new Map();

export default function StoreDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const store = useStore(id);
  const { location } = useDeviceLocation();
  const [machineIdx, setMachineIdx] = useState(0);

  const machine = store.data?.machines[machineIdx] ?? store.data?.machines[0];
  const status = useMachineStatus(machine?.id, machine?.status);
  const history = useMachineHistory(machine?.id);
  const prediction = usePrediction(machine?.id);
  const live = useMachineEvents(machine?.id);

  const favourites = useFavourites();
  const toggleFav = useToggleFavourite();
  const isFavourite = !!favourites.data?.some((s) => s.id === id);

  const walkMin = useMemo(() => {
    if (!store.data) return undefined;
    if (store.data.walkMin != null) return store.data.walkMin;
    return location ? walkMinutes(distanceM(location, store.data.location)) : undefined;
  }, [store.data, location]);

  if (store.isLoading) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top + 60, backgroundColor: colors.bg }}>
        <Loading />
      </View>
    );
  }
  if (!store.data) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top + 60, backgroundColor: colors.bg }}>
        <ErrorState message="Nie znaleziono sklepu." onRetry={() => void store.refetch()} />
        <Button label="Wróć" variant="ghost" onPress={() => router.back()} />
      </View>
    );
  }

  const s = store.data;
  const current = status.data ?? machine?.status;
  const display: DisplayStatus = current?.status ?? "UNKNOWN";
  const tone = toneColors(colors, statusTone(display));
  const confidence = current ? confidenceLabel(current.confidence, display) : null;
  const confirmed = display === "UNKNOWN" ? null : confirmedLabel(current?.confirmedAt);
  const fill = current ? fillLabel(current) : null;
  const predict = predictionText(prediction.data, display);
  const accepts = new Set(machine?.accepts ?? []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}>
        <View style={{ height: 200 + insets.top }}>
          <StoreMap
            preview
            initialCenter={s.location}
            feed={EMPTY_FEED}
            filters={[]}
            selected={{ storeId: s.id, location: s.location, walkMin }}
            showUser={false}
          />
          <View
            style={[styles.headerButtons, { top: insets.top + spacing.sm, paddingHorizontal: spacing.lg }]}
          >
            <IconButton icon="chevronLeft" accessibilityLabel="Wstecz" onPress={() => router.back()} />
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <IconButton
                icon="star"
                active={isFavourite}
                accessibilityLabel={isFavourite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}
                onPress={() => toggleFav.mutate({ storeId: s.id, favourite: !isFavourite })}
              />
              <IconButton
                icon="share"
                accessibilityLabel="Udostępnij"
                onPress={() => void Share.share({ message: `${s.name}, ${s.address} — BottleMap` })}
              />
            </View>
          </View>
        </View>

        <View
          style={{
            marginTop: -spacing.xl,
            backgroundColor: colors.bg,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            padding: spacing.lg,
            gap: spacing.xl,
          }}
        >
          <View style={{ gap: 4 }}>
            <View style={styles.rowBetween}>
              <View style={styles.row}>
                <BrandMark variant="inline" />
                <Text variant="footnote" color="muted">
                  · {openingLabel(s)}
                </Text>
              </View>
              {walkMin != null ? (
                <View style={[styles.walk, { backgroundColor: colors.text, borderRadius: radius.pill }]}>
                  <Text variant="caption" weight="bold" tint={colors.bg}>
                    {walkMin} min
                  </Text>
                </View>
              ) : null}
            </View>
            <Text variant="title1" accessibilityRole="header">
              {s.name}
            </Text>
            <Text variant="footnote" color="muted">
              {s.address}
            </Text>
          </View>

          {s.machines.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {s.machines.map((m, i) => (
                <Chip
                  key={m.id}
                  label={`Automat ${i + 1}`}
                  selected={i === machineIdx}
                  onPress={() => setMachineIdx(i)}
                />
              ))}
            </ScrollView>
          ) : null}

          <View
            accessible
            accessibilityLabel={[
              statusLabel(display),
              confirmed,
              confidence ? `${confidence} pewności` : null,
            ]
              .filter(Boolean)
              .join(", ")}
            style={[
              styles.statusCard,
              { backgroundColor: tone.bg, borderRadius: radius.lg, padding: spacing.lg },
            ]}
          >
            <View style={[styles.statusIcon, { backgroundColor: tone.fg }]}>
              <Icon name={STATUS_ICON[display]} size={22} color="#ffffff" strokeWidth={2.5} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="title3" tint={display === "UNKNOWN" ? colors.text : tone.fg} weight="bold">
                {display === "UNKNOWN" ? "Brak danych" : statusLabel(display)}
              </Text>
              <Text variant="footnote" color="muted">
                {confirmed ?? "Za mało aktualnych zgłoszeń"}
              </Text>
            </View>
            {confidence ? (
              <View style={{ alignItems: "flex-end" }}>
                <Text variant="title3" weight="bold" tint={tone.fg}>
                  {confidence}
                </Text>
                <Text variant="caption" color="muted">
                  pewności
                </Text>
              </View>
            ) : null}
          </View>

          {current?.queue || fill || predict || live === "live" ? (
            <View style={{ gap: 8, marginTop: -spacing.md }}>
              <View style={[styles.row, { flexWrap: "wrap" }]}>
                {current?.queue ? <StatusBadge label="Kolejka" tone="warning" /> : null}
                {fill ? <StatusBadge label={fill} tone="info" /> : null}
                {live === "live" ? <StatusBadge label="Na żywo" tone="success" /> : null}
              </View>
              {predict ? (
                <View style={styles.row}>
                  <Icon name="clock" size={16} color={colors.muted} />
                  <Text variant="footnote" color="text2" style={{ flex: 1 }}>
                    {predict}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          <View>
            <SectionHeader title="Co przyjmuje" />
            <View style={styles.tiles}>
              {ACCEPTS.map((a) => {
                const yes = accepts.has(a.type);
                return (
                  <Card
                    key={a.type}
                    tone={yes ? "accentSoft" : "muted"}
                    style={styles.tile}
                    accessibilityLabel={`${a.label}: ${yes ? "przyjmuje" : "nie przyjmuje"}`}
                  >
                    <IconTile icon={a.icon} tone={yes ? "accent" : "neutral"} size={32} round />
                    <Text variant="footnote" weight="semibold" style={{ marginTop: 10 }}>
                      {a.label}
                    </Text>
                    <Text variant="caption" tint={yes ? colors.accent : colors.muted}>
                      {yes ? "Przyjmuje" : "Nie przyjmuje"}
                    </Text>
                  </Card>
                );
              })}
            </View>
          </View>

          <View>
            <SectionHeader
              title="Ostatnie 24 h"
              trailing={history.data ? reportCountLabel(history.data.totalReports) : undefined}
            />
            {history.data ? (
              <BarChart24h
                bars={historyBars(history.data).map((b) => ({
                  value: b.value,
                  color: b.status === "UNKNOWN" ? colors.idle : toneColors(colors, statusTone(b.status)).fg,
                }))}
                labels={historyLabels(history.data)}
                accessibilityLabel={`Historia statusu z ostatnich 24 godzin, ${reportCountLabel(history.data.totalReports)}`}
              />
            ) : history.isError ? (
              <ErrorState message="Nie udało się pobrać historii." onRetry={() => void history.refetch()} />
            ) : (
              <Loading />
            )}
          </View>
        </View>
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            paddingBottom: insets.bottom + spacing.sm,
            paddingHorizontal: spacing.lg,
            backgroundColor: colors.bg,
            borderTopColor: colors.border,
          },
        ]}
      >
        <Button
          label="Prowadź"
          icon="navigate"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() => void openWalkingDirections(s.location, s.name)}
        />
        <Button
          label="Zgłoś status"
          style={{ flex: 1.4 }}
          disabled={!machine}
          onPress={() =>
            machine && router.push({ pathname: "/report", params: { storeId: s.id, machineId: machine.id } })
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerButtons: {
    position: "absolute",
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  walk: { paddingHorizontal: 10, paddingVertical: 4 },
  statusCard: { flexDirection: "row", alignItems: "center", gap: 12 },
  statusIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  tiles: { flexDirection: "row", gap: 8 },
  tile: { flex: 1, padding: 12 },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    gap: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
