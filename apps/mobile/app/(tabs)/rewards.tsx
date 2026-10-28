import type { Reward } from "@bottlemap/contracts";
import {
  Button,
  Card,
  Icon,
  IconTile,
  ProgressBar,
  SectionHeader,
  Text,
  useTheme,
  type Tone,
} from "@bottlemap/ui-native";
import { router } from "expo-router";
import React, { useRef, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError } from "../../src/api/client";
import { useDistrictRanking, useMe, usePoints, useRedeemReward, useRewards } from "../../src/api/queries";
import { Avatar } from "../../src/components/Avatar";
import { Screen } from "../../src/components/Screen";
import { Empty, ErrorState, Loading } from "../../src/components/States";
import { firstName, formatNumber, formatPln, formatPoints, nextLevelLabel } from "../../src/lib/format";
import { redeemProblemMessage } from "../../src/lib/problems";
import { plural } from "../../src/lib/time";

function newIdempotencyKey(): string {
  return `redeem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export default function RewardsScreen() {
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const me = useMe();
  const points = usePoints();
  const rewards = useRewards();
  const ranking = useDistrictRanking();
  const redeem = useRedeemReward();
  const [showAll, setShowAll] = useState(false);
  // One key per reward until the redemption succeeds, so retries never double-debit.
  const keys = useRef(new Map<string, string>());

  const refreshing = points.isRefetching || rewards.isRefetching || ranking.isRefetching;
  const onRefresh = () => {
    void points.refetch();
    void rewards.refetch();
    void ranking.refetch();
    void me.refetch();
  };

  const onRedeem = (reward: Reward) => {
    Alert.alert(reward.title, `Wymienić ${formatPoints(reward.cost)} na tę nagrodę?`, [
      { text: "Anuluj", style: "cancel" },
      {
        text: "Odbierz",
        onPress: () => {
          const key = keys.current.get(reward.id) ?? newIdempotencyKey();
          keys.current.set(reward.id, key);
          redeem.mutate(
            { rewardId: reward.id, idempotencyKey: key },
            {
              onSuccess: (r) => {
                keys.current.delete(reward.id);
                Alert.alert(
                  "Nagroda odebrana",
                  r.fulfilment.method === "coupon" && r.fulfilment.couponCode
                    ? `Twój kod: ${r.fulfilment.couponCode}\nPozostało ${formatPoints(r.balance)}.`
                    : `Nagroda trafiła do aplikacji Żappka. Pozostało ${formatPoints(r.balance)}.`,
                );
              },
              onError: (e) => {
                // Keep the key only for transport errors (retry); a business rejection is final.
                if (e instanceof ApiError) keys.current.delete(reward.id);
                Alert.alert("Nie udało się", redeemProblemMessage(e instanceof ApiError ? e.problem : e));
              },
            },
          );
        },
      },
    ]);
  };

  const p = points.data;
  const name = me.data?.displayName ?? null;
  const subtitle = [me.data?.district, p ? `poziom ${p.level.name}` : null].filter(Boolean).join(" · ");
  const next = p ? nextLevelLabel(p.level) : null;

  const hero = (
    <View
      style={{
        backgroundColor: colors.hero,
        paddingTop: insets.top + spacing.lg,
        paddingHorizontal: spacing.lg,
        paddingBottom: spacing.xl,
        borderBottomLeftRadius: radius.xl,
        borderBottomRightRadius: radius.xl,
        gap: spacing.lg,
        marginBottom: spacing.lg,
      }}
    >
      <View style={styles.row}>
        <Avatar name={name} />
        <View style={{ flex: 1 }}>
          <Text variant="title3" color="heroText" weight="bold" accessibilityRole="header">
            {firstName(name) ? `Cześć, ${firstName(name)}` : "Cześć!"}
          </Text>
          {subtitle ? (
            <Text variant="footnote" tint="rgba(255,255,255,0.7)">
              {subtitle}
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Konto"
          onPress={() => router.navigate("/account")}
          style={[styles.heroBtn, { backgroundColor: "rgba(255,255,255,0.12)" }]}
        >
          <Icon name="chevronRight" size={18} color={colors.heroText} />
        </Pressable>
      </View>
      <View
        style={{
          backgroundColor: "rgba(255,255,255,0.08)",
          borderRadius: radius.lg,
          padding: spacing.lg,
          gap: 8,
        }}
      >
        <Text variant="footnote" tint="rgba(255,255,255,0.7)">
          Twoje punkty
        </Text>
        <View style={[styles.rowBetween, { alignItems: "flex-end" }]}>
          <Text
            variant="display"
            color="heroText"
            accessibilityLabel={p ? formatPoints(p.balance) : "Ładowanie"}
          >
            {p ? formatNumber(p.balance) : "—"}
          </Text>
          {next ? (
            <Text variant="footnote" color="heroText" weight="semibold" style={{ marginBottom: 6 }}>
              {next}
            </Text>
          ) : null}
        </View>
        {p ? (
          <ProgressBar
            value={p.level.progress}
            color={colors.success}
            trackColor="rgba(255,255,255,0.15)"
            accessibilityLabel={next ?? `Poziom ${p.level.name}`}
          />
        ) : null}
        {p && p.pending > 0 ? (
          <Text variant="caption" tint="rgba(255,255,255,0.7)">
            +{formatPoints(p.pending)} oczekuje na potwierdzenie
          </Text>
        ) : null}
      </View>
    </View>
  );

  const stats: { value: string; label: string; tone?: boolean }[] = p
    ? [
        {
          value: formatNumber(p.stats.reports),
          label: plural(p.stats.reports, "zgłoszenie", "zgłoszenia", "zgłoszeń"),
        },
        ...(p.stats.depositRecoveredPln != null
          ? [{ value: formatPln(p.stats.depositRecoveredPln), label: "odzyskanej kaucji" }]
          : []),
        ...(p.stats.containersReturned != null
          ? [
              {
                value: formatNumber(p.stats.containersReturned),
                label: plural(
                  p.stats.containersReturned,
                  "oddane opakowanie",
                  "oddane opakowania",
                  "oddanych opakowań",
                ),
                tone: true,
              },
            ]
          : []),
      ]
    : [];

  const rankColors = [colors.success, colors.info, colors.teal, colors.warning, colors.muted];
  const items = rewards.data ?? [];
  const visible = showAll ? items : items.slice(0, 4);

  return (
    <Screen withTabBar hero={hero} refreshing={refreshing} onRefresh={onRefresh}>
      {points.isError ? <ErrorState onRetry={() => void points.refetch()} /> : null}

      {stats.length ? (
        <View style={styles.stats}>
          {stats.map((s) => (
            <Card key={s.label} tone={s.tone ? "accentSoft" : "surface"} style={{ flex: 1, padding: 12 }}>
              <Text variant="title3" weight="bold" tint={s.tone ? colors.accent : undefined}>
                {s.value}
              </Text>
              <Text variant="caption" color={s.tone ? "accent" : "muted"}>
                {s.label}
              </Text>
            </Card>
          ))}
        </View>
      ) : null}

      <View>
        <SectionHeader
          title="Wymień punkty"
          trailing={items.length > 4 ? (showAll ? "Mniej" : "Wszystkie") : undefined}
          onTrailingPress={() => setShowAll((v) => !v)}
        />
        {rewards.isLoading ? (
          <Loading />
        ) : rewards.isError ? (
          <ErrorState onRetry={() => void rewards.refetch()} />
        ) : items.length === 0 ? (
          <Empty message="Brak nagród do wymiany." />
        ) : (
          <ScrollView
            horizontal={!showAll}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={showAll ? styles.grid : { gap: spacing.md }}
            scrollEnabled={!showAll}
          >
            {visible.map((r, i) => (
              <RewardCard
                key={r.id}
                reward={r}
                tone={i % 2 === 0 ? "success" : "info"}
                busy={redeem.isPending && redeem.variables?.rewardId === r.id}
                onRedeem={() => onRedeem(r)}
              />
            ))}
          </ScrollView>
        )}
      </View>

      <View>
        <SectionHeader title="Ranking dzielnic" />
        {ranking.isLoading ? (
          <Loading />
        ) : ranking.isError ? (
          <ErrorState onRetry={() => void ranking.refetch()} />
        ) : (ranking.data?.items.length ?? 0) === 0 ? (
          <Empty message="Ranking pojawi się po pierwszych zgłoszeniach w tym miesiącu." />
        ) : (
          <View style={{ gap: spacing.md }}>
            {ranking.data!.items.map((d, i) => (
              <View
                key={d.district}
                style={styles.rankRow}
                accessible
                accessibilityLabel={`${d.rank}. ${d.district}, ${formatPoints(d.points)}`}
              >
                <Text variant="footnote" color="muted" style={{ width: 16 }}>
                  {d.rank}
                </Text>
                <Text
                  variant="body"
                  weight={i === 0 ? "semibold" : "regular"}
                  style={{ width: 110 }}
                  numberOfLines={1}
                >
                  {d.district}
                </Text>
                <View style={{ flex: 1 }}>
                  <ProgressBar value={d.relative} height={6} color={rankColors[i % rankColors.length]} />
                </View>
              </View>
            ))}
          </View>
        )}
      </View>
    </Screen>
  );
}

function RewardCard({
  reward,
  tone,
  busy,
  onRedeem,
}: {
  reward: Reward;
  tone: Tone;
  busy: boolean;
  onRedeem: () => void;
}) {
  const { colors } = useTheme();
  const isZabka = /[żz]abk/i.test(reward.partner);
  const accent = tone === "info" ? colors.info : colors.accent;
  return (
    <Card style={{ width: 160, gap: 10 }} tone={tone === "info" ? "surface" : "accentSoft"}>
      <View style={styles.rowBetween}>
        <IconTile icon={/kaw/i.test(reward.title) ? "coffee" : "ticket"} tone={tone} size={36} round />
        <Text variant="caption" weight="bold" tint={accent}>
          {isZabka ? "żabka" : reward.partner}
        </Text>
      </View>
      <Text variant="headline" numberOfLines={2} style={{ minHeight: 40 }}>
        {reward.title}
      </Text>
      <View style={styles.rowBetween}>
        <Text variant="footnote" weight="semibold" tint={accent}>
          {formatPoints(reward.cost)}
        </Text>
      </View>
      {reward.affordable ? (
        <Button label="Odbierz" size="sm" loading={busy} onPress={onRedeem} />
      ) : (
        <Button
          label={`Brakuje ${formatNumber(reward.missing ?? 0)}`}
          size="sm"
          variant="secondary"
          disabled
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heroBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  stats: { flexDirection: "row", gap: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  rankRow: { flexDirection: "row", alignItems: "center", gap: 12 },
});
