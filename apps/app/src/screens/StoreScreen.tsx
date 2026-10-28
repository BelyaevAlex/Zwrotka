import type { ContainerType, DisplayStatus } from "@bottlemap/contracts";
import { distanceM, walkMinutes } from "@bottlemap/domain";
import {
  BarChart24h,
  Button,
  Chip,
  Icon,
  IconButton,
  IconTile,
  SectionHeader,
  StatusBadge,
  toneClass,
  type IconName,
} from "@bottlemap/ui-app";
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  useFavourites,
  useMachineHistory,
  useMachineStatus,
  usePrediction,
  useStore,
  useToggleFavourite,
} from "../api/queries";
import { useMachineEvents } from "../api/sse";
import { ChainMark } from "../components/ChainMark";
import { directionsHref } from "../components/directions";
import { ErrorState, Loading } from "../components/States";
import { StoreMap } from "../components/StoreMap";
import { useOnline } from "../hooks/useOnline";
import { historyBars, historyLabels, reportCountLabel } from "../lib/history";
import { predictionText } from "../lib/prediction";
import { confidenceLabel, fillLabel, statusLabel, statusTone } from "../lib/status";
import { confirmedLabel, openingLabel } from "../lib/time";
import { useLocation } from "../location/LocationProvider";

const ACCEPTS: { type: ContainerType; label: string; icon: IconName }[] = [
  { type: "PET", label: "Butelki PET", icon: "bottle" },
  { type: "CAN", label: "Puszki", icon: "can" },
  { type: "GLASS", label: "Szkło", icon: "glass" },
];

const STATUS_ICON: Record<DisplayStatus, IconName> = {
  WORKING: "check",
  FULL: "full",
  BROKEN: "alert",
  UNKNOWN: "help",
};

const EMPTY_FEED = new Map();

export default function StoreScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const online = useOnline();
  const store = useStore(id);
  const { fix } = useLocation();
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
    return fix ? walkMinutes(distanceM(fix.location, store.data.location)) : undefined;
  }, [store.data, fix]);

  const back = () => (window.history.length > 1 ? navigate(-1) : navigate("/mapa"));

  if (store.isLoading) {
    return (
      <main className="page">
        <Loading />
      </main>
    );
  }
  if (!store.data) {
    return (
      <main className="page">
        <ErrorState message="Nie znaleziono sklepu." onRetry={() => void store.refetch()} />
        <Button variant="ghost" onClick={back}>
          Wróć
        </Button>
      </main>
    );
  }

  const s = store.data;
  const current = status.data ?? machine?.status;
  const display: DisplayStatus = current?.status ?? "UNKNOWN";
  const tone = statusTone(display);
  const confidence = current ? confidenceLabel(current.confidence, display) : null;
  const confirmed = display === "UNKNOWN" ? null : confirmedLabel(current?.confirmedAt);
  // Fill level only from telemetry, never invented; prediction hidden for insufficient_data.
  const fill = current ? fillLabel(current) : null;
  const predict = predictionText(prediction.data, display);
  const accepts = new Set(machine?.accepts ?? []);

  const share = async () => {
    const url = window.location.href;
    const text = `${s.name}, ${s.address} — BottleMap`;
    try {
      if (navigator.share) await navigator.share({ title: s.name, text, url });
      else await navigator.clipboard?.writeText(`${text} ${url}`);
    } catch {
      // share sheet dismissed
    }
  };

  return (
    <>
      <div className="store-hero">
        <StoreMap
          preview
          initialCenter={s.location}
          feed={EMPTY_FEED}
          filters={[]}
          selected={{ storeId: s.id, location: s.location, walkMin }}
        />
        <div className="store-hero__buttons">
          <IconButton icon="chevronLeft" label="Wstecz" onClick={back} />
          <div className="row">
            <IconButton
              icon="star"
              label={isFavourite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}
              aria-pressed={isFavourite}
              onClick={() => toggleFav.mutate({ storeId: s.id, favourite: !isFavourite })}
            />
            <IconButton icon="share" label="Udostępnij" onClick={() => void share()} />
          </div>
        </div>
      </div>

      <main className="store-body">
        <div className="stack" style={{ gap: 4 }}>
          <div className="row row--between">
            <span className="row small">
              <ChainMark chain={s.chain} chainKey={s.chainKey} />
              <span className="muted">· {openingLabel(s)}</span>
            </span>
            {walkMin != null ? <span className="walk-pill">{walkMin} min</span> : null}
          </div>
          <h1 className="page__title" style={{ fontSize: 26 }}>
            {s.name}
          </h1>
          <span className="muted small">{s.address}</span>
        </div>

        {s.machines.length > 1 ? (
          <div className="chips" style={{ padding: 0 }} role="group" aria-label="Automaty w sklepie">
            {s.machines.map((m, i) => (
              <Chip
                key={m.id}
                label={`Automat ${i + 1}`}
                selected={i === machineIdx}
                onClick={() => setMachineIdx(i)}
              />
            ))}
          </div>
        ) : null}

        <section
          className={`status-card ${toneClass(tone)}`}
          aria-label={[statusLabel(display), confirmed, confidence ? `${confidence} pewności` : null]
            .filter(Boolean)
            .join(", ")}
          aria-live="polite"
        >
          <span className="status-card__icon" aria-hidden="true">
            <Icon name={STATUS_ICON[display]} size={22} strokeWidth={2.5} />
          </span>
          <div style={{ flex: 1 }}>
            <p
              className="status-card__title"
              style={display === "UNKNOWN" ? { color: "var(--bm-text)" } : undefined}
            >
              {display === "UNKNOWN" ? "Brak danych" : statusLabel(display)}
            </p>
            <span className="muted small">{confirmed ?? "Za mało aktualnych zgłoszeń"}</span>
          </div>
          {confidence ? (
            <div className="status-card__pct">
              {confidence}
              <div className="muted small" style={{ fontWeight: 400 }}>
                pewności
              </div>
            </div>
          ) : null}
        </section>

        {current?.queue || fill || predict || live === "live" ? (
          <div className="stack" style={{ marginTop: -12 }}>
            <div className="row" style={{ flexWrap: "wrap" }}>
              {current?.queue ? <StatusBadge label="Kolejka" tone="warning" /> : null}
              {fill ? <StatusBadge label={fill} tone="info" /> : null}
              {live === "live" ? <StatusBadge label="Na żywo" tone="success" /> : null}
            </div>
            {predict ? (
              <p className="row small" style={{ margin: 0, color: "var(--bm-text2)" }}>
                <Icon name="clock" size={16} />
                {predict}
              </p>
            ) : null}
          </div>
        ) : null}

        <section>
          <SectionHeader title="Co przyjmuje" />
          <div className="tiles">
            {ACCEPTS.map((a) => {
              const yes = accepts.has(a.type);
              return (
                <div key={a.type} className={`accept-tile${yes ? " accept-tile--yes" : ""}`}>
                  <IconTile icon={a.icon} tone={yes ? "accent" : "neutral"} size={32} round />
                  <strong style={{ marginTop: 8 }}>{a.label}</strong>
                  <span className="accept-tile__state">{yes ? "Przyjmuje" : "Nie przyjmuje"}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section>
          <SectionHeader
            title="Ostatnie 24 h"
            trailing={history.data ? reportCountLabel(history.data.totalReports) : undefined}
          />
          {history.data ? (
            <BarChart24h
              label={`Historia statusu z ostatnich 24 godzin, ${reportCountLabel(history.data.totalReports)}`}
              bars={historyBars(history.data).map((b) => ({
                value: b.value,
                tone: b.status === "UNKNOWN" ? "idle" : statusTone(b.status),
              }))}
              labels={historyLabels(history.data)}
            />
          ) : history.isError ? (
            <ErrorState message="Nie udało się pobrać historii." onRetry={() => void history.refetch()} />
          ) : (
            <Loading />
          )}
        </section>
      </main>

      <div className="footer-bar">
        <Button
          variant="outline"
          icon="navigate"
          href={directionsHref(s.location)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Prowadź
        </Button>
        <Button
          className="grow"
          disabled={!machine || !online}
          title={!online ? "Zgłoszenia wymagają połączenia z internetem" : undefined}
          onClick={() => machine && navigate(`/report/${machine.id}?store=${encodeURIComponent(s.id)}`)}
        >
          Zgłoś status
        </Button>
      </div>
    </>
  );
}
