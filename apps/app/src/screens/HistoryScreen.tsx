import { Card, SectionHeader } from "@bottlemap/ui-app";
import { useNavigate } from "react-router-dom";
import { useFavourites, usePoints } from "../api/queries";
import { useStatusFeed } from "../api/statusFeed";
import { Empty, ErrorState, Loading } from "../components/States";
import { StoreRow } from "../components/StoreRow";
import { formatNumber } from "../lib/format";
import { plural } from "../lib/time";

/**
 * "Historia": the user's activity summary and favourite machines with live status.
 * (The API has no per-user report list yet.)
 */
export default function HistoryScreen() {
  const navigate = useNavigate();
  const points = usePoints();
  const favourites = useFavourites();
  const { feed } = useStatusFeed();
  const p = points.data;

  return (
    <main className="page">
      <h1 className="page__title">Historia</h1>
      <section>
        <SectionHeader title="Twoja aktywność" />
        {p ? (
          <div className="tiles">
            <Stat
              value={formatNumber(p.stats.reports)}
              label={plural(p.stats.reports, "zgłoszenie", "zgłoszenia", "zgłoszeń")}
            />
            <Stat value={formatNumber(p.pending)} label="pkt oczekujących" />
            <Stat value={formatNumber(p.lifetime)} label="pkt łącznie" />
          </div>
        ) : points.isError ? (
          <ErrorState onRetry={() => void points.refetch()} />
        ) : (
          <Loading />
        )}
      </section>

      <section id="ulubione">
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
          <div className="stack" style={{ gap: 4 }}>
            {favourites.data!.map((s) => (
              <StoreRow key={s.id} store={s} feed={feed} onClick={() => navigate(`/store/${s.id}`)} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <Card style={{ padding: 12 }}>
      <div className="stat-value">{value}</div>
      <div className="small muted">{label}</div>
    </Card>
  );
}
