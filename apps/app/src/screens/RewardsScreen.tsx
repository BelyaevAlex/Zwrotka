import type { Reward } from "@bottlemap/contracts";
import {
  Avatar,
  Button,
  Card,
  Dialog,
  Icon,
  IconTile,
  ProgressBar,
  SectionHeader,
  type Tone,
} from "@bottlemap/ui-app";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../api/client";
import { useDistrictRanking, useMe, usePoints, useRedeemReward, useRewards } from "../api/queries";
import { Empty, ErrorState, Loading } from "../components/States";
import { firstName, formatNumber, formatPln, formatPoints, initials, nextLevelLabel } from "../lib/format";
import { redeemProblemMessage } from "../lib/problems";
import { plural } from "../lib/time";

function newIdempotencyKey(): string {
  return `redeem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

const RANK_TONES: Tone[] = ["success", "info", "teal", "warning", "neutral"];

export default function RewardsScreen() {
  const me = useMe();
  const points = usePoints();
  const rewards = useRewards();
  const ranking = useDistrictRanking();
  const redeem = useRedeemReward();
  const [showAll, setShowAll] = useState(false);
  const [confirm, setConfirm] = useState<Reward | null>(null);
  const [result, setResult] = useState<{ title: string; body: string } | null>(null);
  // One key per reward until the redemption succeeds, so retries never double-debit.
  const keys = useRef(new Map<string, string>());

  const doRedeem = (reward: Reward) => {
    setConfirm(null);
    const key = keys.current.get(reward.id) ?? newIdempotencyKey();
    keys.current.set(reward.id, key);
    redeem.mutate(
      { rewardId: reward.id, idempotencyKey: key },
      {
        onSuccess: (r) => {
          keys.current.delete(reward.id);
          setResult({
            title: "Nagroda odebrana",
            body:
              r.fulfilment.method === "coupon" && r.fulfilment.couponCode
                ? `Twój kod: ${r.fulfilment.couponCode}. Pozostało ${formatPoints(r.balance)}.`
                : `Nagroda trafiła do aplikacji Żappka. Pozostało ${formatPoints(r.balance)}.`,
          });
        },
        onError: (e) => {
          // Keep the key only for transport errors (retry); a business rejection is final.
          if (e instanceof ApiError) keys.current.delete(reward.id);
          setResult({
            title: "Nie udało się",
            body: redeemProblemMessage(e instanceof ApiError ? e.problem : e),
          });
        },
      },
    );
  };

  const p = points.data;
  const name = me.data?.displayName ?? null;
  const subtitle = [me.data?.district, p ? `poziom ${p.level.name}` : null].filter(Boolean).join(" · ");
  const next = p ? nextLevelLabel(p.level) : null;

  const stats: { value: string; label: string; accent?: boolean }[] = p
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
                accent: true,
              },
            ]
          : []),
      ]
    : [];

  const items = rewards.data ?? [];
  const visible = showAll ? items : items.slice(0, 4);

  return (
    <>
      <header className="hero">
        <div className="row" style={{ gap: 12 }}>
          <Avatar initials={initials(name)} />
          <div style={{ flex: 1 }}>
            <h1 style={{ margin: 0, fontSize: 20 }}>
              {firstName(name) ? `Cześć, ${firstName(name)}` : "Cześć!"}
            </h1>
            {subtitle ? <span className="hero__muted">{subtitle}</span> : null}
          </div>
          <Link to="/account" className="hero__btn" aria-label="Konto">
            <Icon name="chevronRight" size={18} />
          </Link>
        </div>
        <div className="hero__card">
          <span className="hero__muted">Twoje punkty</span>
          <div className="row row--between" style={{ alignItems: "flex-end" }}>
            <span className="hero__points" aria-label={p ? formatPoints(p.balance) : "Ładowanie"}>
              {p ? formatNumber(p.balance) : "—"}
            </span>
            {next ? <strong className="small">{next}</strong> : null}
          </div>
          {p ? (
            <ProgressBar
              value={p.level.progress}
              trackColor="rgba(255,255,255,0.15)"
              label={next ?? `Poziom ${p.level.name}`}
            />
          ) : null}
          {p && p.pending > 0 ? (
            <span className="hero__muted">+{formatPoints(p.pending)} oczekuje na potwierdzenie</span>
          ) : null}
        </div>
      </header>

      <main className="page" style={{ paddingTop: 16 }}>
        {points.isError ? <ErrorState onRetry={() => void points.refetch()} /> : null}
        {stats.length ? (
          <div className="tiles">
            {stats.map((s) => (
              <Card
                key={s.label}
                variant={s.accent ? "soft" : "surface"}
                tone={s.accent ? "accent" : undefined}
                style={{ padding: 12 }}
              >
                <div className="stat-value" style={s.accent ? { color: "var(--bm-accent)" } : undefined}>
                  {s.value}
                </div>
                <div className="small" style={{ color: s.accent ? "var(--bm-accent)" : "var(--bm-muted)" }}>
                  {s.label}
                </div>
              </Card>
            ))}
          </div>
        ) : null}

        <section>
          <SectionHeader
            title="Wymień punkty"
            trailing={items.length > 4 ? (showAll ? "Mniej" : "Wszystkie") : undefined}
            onTrailingClick={() => setShowAll((v) => !v)}
          />
          {rewards.isLoading ? (
            <Loading />
          ) : rewards.isError ? (
            <ErrorState onRetry={() => void rewards.refetch()} />
          ) : items.length === 0 ? (
            <Empty message="Brak nagród do wymiany." />
          ) : (
            <div className={showAll ? "rewards-grid" : "rewards-scroll"}>
              {visible.map((r, i) => (
                <RewardCard
                  key={r.id}
                  reward={r}
                  tone={i % 2 === 0 ? "accent" : "info"}
                  busy={redeem.isPending && redeem.variables?.rewardId === r.id}
                  onRedeem={() => setConfirm(r)}
                />
              ))}
            </div>
          )}
        </section>

        <section>
          <SectionHeader title="Ranking dzielnic" />
          {ranking.isLoading ? (
            <Loading />
          ) : ranking.isError ? (
            <ErrorState onRetry={() => void ranking.refetch()} />
          ) : (ranking.data?.items.length ?? 0) === 0 ? (
            <Empty message="Ranking pojawi się po pierwszych zgłoszeniach w tym miesiącu." />
          ) : (
            <ol className="stack" style={{ listStyle: "none", padding: 0, margin: 0, gap: 12 }}>
              {ranking.data!.items.map((d, i) => (
                <li
                  key={d.district}
                  className="rank-row"
                  aria-label={`${d.rank}. ${d.district}, ${formatPoints(d.points)}`}
                >
                  <span className="muted small">{d.rank}</span>
                  <span
                    style={{ fontWeight: i === 0 ? 700 : 400, overflow: "hidden", textOverflow: "ellipsis" }}
                  >
                    {d.district}
                  </span>
                  <ProgressBar value={d.relative} height={6} tone={RANK_TONES[i % RANK_TONES.length]} />
                </li>
              ))}
            </ol>
          )}
        </section>
      </main>

      <Dialog
        open={!!confirm}
        title={confirm?.title ?? ""}
        onClose={() => setConfirm(null)}
        actions={
          <>
            <Button block onClick={() => confirm && doRedeem(confirm)}>
              Odbierz
            </Button>
            <Button block variant="secondary" onClick={() => setConfirm(null)}>
              Anuluj
            </Button>
          </>
        }
      >
        {confirm ? `Wymienić ${formatPoints(confirm.cost)} na tę nagrodę?` : null}
      </Dialog>
      <Dialog
        open={!!result}
        title={result?.title ?? ""}
        onClose={() => setResult(null)}
        actions={
          <Button block onClick={() => setResult(null)}>
            OK
          </Button>
        }
      >
        {result?.body}
      </Dialog>
    </>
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
  const isZabka = /[żz]abk/i.test(reward.partner);
  const color = tone === "info" ? "var(--bm-info)" : "var(--bm-accent)";
  return (
    <Card variant="soft" tone={tone} className="reward-card">
      <div className="row row--between">
        <IconTile icon={/kaw/i.test(reward.title) ? "coffee" : "ticket"} tone={tone} size={36} round />
        <strong className="small" style={{ color }}>
          {isZabka ? "żabka" : reward.partner}
        </strong>
      </div>
      <p className="reward-card__title">{reward.title}</p>
      <strong className="small" style={{ color }}>
        {formatPoints(reward.cost)}
      </strong>
      {reward.affordable ? (
        <Button size="sm" loading={busy} onClick={onRedeem}>
          Odbierz
        </Button>
      ) : (
        <Button size="sm" variant="secondary" disabled>
          {`Brakuje ${formatNumber(reward.missing ?? 0)}`}
        </Button>
      )}
    </Card>
  );
}
