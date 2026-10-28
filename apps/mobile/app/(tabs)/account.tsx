import type { NotificationPreferences } from "@bottlemap/contracts";
import {
  Button,
  Card,
  Group,
  Icon,
  NavRow,
  ProgressBar,
  SectionHeader,
  SwitchRow,
  Text,
  useTheme,
} from "@bottlemap/ui-native";
import { useFocusEffect, router } from "expo-router";
import * as Linking from "expo-linking";
import React, { useCallback, useState } from "react";
import { ActionSheetIOS, Alert, Platform, Pressable, StyleSheet, View } from "react-native";
import {
  shareCoarseLocation,
  useFavourites,
  useMe,
  useNotificationPrefs,
  usePoints,
  useSetNotificationPrefs,
  useUpdateMe,
} from "../../src/api/queries";
import { Avatar } from "../../src/components/Avatar";
import { Screen } from "../../src/components/Screen";
import { ErrorState, Loading } from "../../src/components/States";
import { config } from "../../src/config";
import { captureReportLocation, locationPermissionLabel } from "../../src/hooks/useLocation";
import { FILTERS, filterLabel, type FilterKey } from "../../src/lib/filters";
import { formatPoints } from "../../src/lib/format";
import { memberSinceLabel } from "../../src/lib/time";
import { ensurePushRegistration } from "../../src/notifications";
import { useDefaultFilter } from "../../src/preferences";

export default function AccountScreen() {
  const { colors, spacing, radius } = useTheme();
  const me = useMe();
  const points = usePoints();
  const favourites = useFavourites();
  const prefs = useNotificationPrefs();
  const setPrefs = useSetNotificationPrefs();
  const updateMe = useUpdateMe();
  const [defaultFilter, setDefaultFilter] = useDefaultFilter();
  const [locationLabel, setLocationLabel] = useState("…");

  useFocusEffect(
    useCallback(() => {
      locationPermissionLabel()
        .then(setLocationLabel)
        .catch(() => setLocationLabel("—"));
    }, []),
  );

  const togglePref = async (key: keyof NotificationPreferences, value: boolean) => {
    if (!prefs.data) return;
    if (value) {
      const ok = await ensurePushRegistration().catch(() => false);
      if (!ok) {
        Alert.alert(
          "Powiadomienia wyłączone",
          "Zezwól BottleMap na powiadomienia w ustawieniach systemu, aby je otrzymywać.",
          [
            { text: "Anuluj", style: "cancel" },
            { text: "Ustawienia", onPress: () => void Linking.openSettings() },
          ],
        );
        return;
      }
      // Nearby alerts need a coarse last-known location (consent = this switch + OS permission).
      if (key === "nearbyFull") {
        const fix = await captureReportLocation().catch(() => null);
        if (fix) await shareCoarseLocation(fix.location).catch(() => undefined);
      }
    }
    setPrefs.mutate({ ...prefs.data, [key]: value });
  };

  const chooseDefaultFilter = () => {
    const options: { label: string; value: FilterKey | null }[] = [
      ...FILTERS.map((f) => ({ label: f.label, value: f.key })),
      { label: "Brak", value: null },
    ];
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: "Domyślny filtr",
          options: [...options.map((o) => o.label), "Anuluj"],
          cancelButtonIndex: options.length,
        },
        (i) => {
          const o = options[i];
          if (o) setDefaultFilter(o.value);
        },
      );
    } else {
      Alert.alert("Domyślny filtr", undefined, [
        ...options.map((o) => ({ text: o.label, onPress: () => setDefaultFilter(o.value) })),
        { text: "Anuluj", style: "cancel" as const },
      ]);
    }
  };

  const m = me.data;
  const p = points.data;

  return (
    <Screen
      title="Konto"
      withTabBar
      refreshing={me.isRefetching}
      onRefresh={() => {
        void me.refetch();
        void points.refetch();
        void prefs.refetch();
        void favourites.refetch();
      }}
    >
      {me.isLoading ? (
        <Loading />
      ) : me.isError || !m ? (
        <ErrorState onRetry={() => void me.refetch()} />
      ) : (
        <Card>
          <View style={styles.row}>
            <Avatar name={m.displayName} size={56} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="callout">{m.displayName ?? "Anonimowy użytkownik"}</Text>
              <Text variant="footnote" color="muted">
                {[m.district, memberSinceLabel(m.memberSince)].filter(Boolean).join(" · ")}
              </Text>
              {m.zappkaLinked ? (
                <View style={styles.row}>
                  <Text variant="caption" weight="bold">
                    żabka
                  </Text>
                  <Text variant="caption" color="accent">
                    Żappka połączona
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </Card>
      )}

      {p ? (
        <Card tone="hero">
          <View style={[styles.row, { justifyContent: "space-between" }]}>
            <View>
              <Text variant="footnote" tint="rgba(255,255,255,0.7)">
                Poziom {p.level.name}
              </Text>
              <Text variant="title2" color="heroText">
                {formatPoints(p.balance)}
              </Text>
            </View>
            <Button label="Wymień" size="sm" onPress={() => router.navigate("/rewards")} />
          </View>
          <View style={{ marginTop: spacing.md }}>
            <ProgressBar
              value={p.level.progress}
              color={colors.success}
              trackColor="rgba(255,255,255,0.15)"
            />
          </View>
        </Card>
      ) : null}

      <View>
        <SectionHeader title="Powiadomienia" />
        {prefs.data ? (
          <Group>
            <SwitchRow
              icon="alert"
              tone="danger"
              title="Awaria w ulubionych"
              value={prefs.data.favouriteBroken}
              onValueChange={(v) => void togglePref("favouriteBroken", v)}
            />
            <SwitchRow
              icon="full"
              tone="warning"
              title="Pełny automat w pobliżu"
              value={prefs.data.nearbyFull}
              onValueChange={(v) => void togglePref("nearbyFull", v)}
            />
            <SwitchRow
              icon="clock"
              tone="info"
              title="Przypomnienie o zwrocie"
              value={prefs.data.returnReminder}
              onValueChange={(v) => void togglePref("returnReminder", v)}
              last
            />
          </Group>
        ) : prefs.isError ? (
          <ErrorState onRetry={() => void prefs.refetch()} />
        ) : (
          <Loading />
        )}
      </View>

      <View>
        <SectionHeader title="Mapa i zgłoszenia" />
        <Group>
          <NavRow
            icon="map"
            tone="success"
            title="Domyślny filtr"
            value={filterLabel(defaultFilter)}
            onPress={chooseDefaultFilter}
          />
          <NavRow
            icon="star"
            tone="warning"
            title="Ulubione automaty"
            value={favourites.data ? String(favourites.data.length) : undefined}
            onPress={() => router.navigate("/history")}
          />
          <NavRow
            icon="navigate"
            tone="info"
            title="Lokalizacja"
            value={locationLabel}
            onPress={() => void Linking.openSettings()}
          />
          <SwitchRow
            icon="shield"
            tone="success"
            title="Anonimowe zgłoszenia"
            value={m?.anonymousReports ?? false}
            disabled={!m}
            onValueChange={(v) => updateMe.mutate({ anonymousReports: v })}
            last={!m?.zappkaAvailable}
          />
          {m?.zappkaAvailable ? (
            <NavRow
              icon="gift"
              tone="success"
              title={m.zappkaLinked ? "Żappka połączona" : "Połącz konto Żappka"}
              value={m.zappkaLinked ? "Połączono" : undefined}
              last
              onPress={() => {
                if (m.zappkaLinked) return;
                if (!config.zappkaAuthUrl) {
                  Alert.alert("Żappka", "Łączenie konta Żappka nie jest jeszcze dostępne.");
                  return;
                }
                const redirect = Linking.createURL("zappka");
                const sep = config.zappkaAuthUrl.includes("?") ? "&" : "?";
                void Linking.openURL(
                  `${config.zappkaAuthUrl}${sep}redirect_uri=${encodeURIComponent(redirect)}`,
                );
              }}
            />
          ) : null}
        </Group>
      </View>

      <Group>
        <Pressable
          accessibilityRole="link"
          onPress={() => void Linking.openURL(`mailto:${config.helpEmail}`)}
          style={[styles.row, { padding: spacing.lg, borderRadius: radius.lg }]}
        >
          <Icon name="help" size={20} color={colors.muted} />
          <Text variant="body" style={{ flex: 1 }}>
            Pomoc i kontakt
          </Text>
          <Icon name="chevronRight" size={16} color={colors.subtle} />
        </Pressable>
      </Group>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
});
