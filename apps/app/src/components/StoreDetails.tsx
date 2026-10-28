/**
 * Machine/store details shared by the phone map's bottom sheet and the laptop card
 * (change map-sheet-store-details). Extracted from the former store page.
 */
import type { ContainerType, DisplayStatus, Prediction, StoreDetail } from "@bottlemap/contracts";
import { distanceM, walkMinutes } from "@bottlemap/domain";
import {
  BarChart24h,
  Button,
  Icon,
  IconButton,
  IconTile,
  SectionHeader,
  StatusBadge,
  toneClass,
  type IconName,
} from "@bottlemap/ui-app";
import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  useFavourites,
  useMachineHistory,
  useMachineStatus,
  usePrediction,
  useStore,
  useToggleFavourite,
} from "../api/queries";
import { useMachineEvents } from "../api/sse";
import { useOnline } from "../hooks/useOnline";
import { chainName } from "../lib/chains";
import { historyBars, historyLabels, reportCountLabel } from "../lib/history";
import { nearestWorking } from "../lib/mapFilters";
import { predictionText } from "../lib/prediction";
import { confidenceLabel, fillLabel, statusLabel, statusTone } from "../lib/status";
import type { FeedIndex } from "../lib/statusFeed";
import { markProps } from "../lib/storeChain";
import { confirmedLabel, distanceLabel, openingLabel } from "../lib/time";
import { BrandMark } from "./BrandMark";
import { directionsHref } from "./directions";
import { ErrorState, Loading } from "./States";
import { machineCountLabel, storeWalkMin } from "./StoreRow";
import { useMapData } from "./useMapData";

/** Points for a status report (shown on the button; the actual amount comes with the response). */
const REPORT_POINTS = 10;

const ACCEPTS: { type: ContainerType; label: string; short: string; icon: IconName }[] = [
  { type: "PET", label: "Butelki PET", short: "PET", icon: "bottle" },
  { type: "CAN", label: "Puszki", short: "puszki", icon: "can" },
  { type: "GLASS", label: "Szkło", short: "szkło", icon: "glass" },
];

const STATUS_ICON: Record<DisplayStatus, IconName> = {
  WORKING: "check",
  FULL: "full",
  BROKEN: "alert",
  UNKNOWN: "help",
};

/** "~14:30" when a FULL machine is likely emptied within the prediction horizon. */
function refillTime(
  prediction: Prediction | undefined,
  status: DisplayStatus,
  now = new Date(),
): string | null {
  if (status !== "FULL" || !prediction || prediction.basis === "insufficient_data") return null;
  if (prediction.pEmptied == null || prediction.pEmptied < 0.5) return null;
  const at = new Date(now.getTime() + prediction.horizonMin * 60_000);
  return `~${at.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}`;
}

function acceptsText(accepts: readonly ContainerType[]): string {
  return ACCEPTS.filter((a) => accepts.includes(a.type))
    .map((a) => a.short)
    .join(" · ");
}

/** Everything the details views need, loaded for one store. */
export function useStoreDetails(id: string | undefined) {
  const navigate = useNavigate();
  const online = useOnline();
  const store = useStore(id);
  const { fix, feed, stores, nearby } = useMapData();
  // The detail payload has no distance; the nearby list does (around the user or map centre).
  const listed = nearby.data?.find((x) => x.id === id);
  const [machineIdx, setMachineIdx] = useState(0);

  const machine = store.data?.machines[machineIdx] ?? store.data?.machines[0];
  const status = useMachineStatus(machine?.id, machine?.status);
  const history = useMachineHistory(machine?.id);
  const prediction = usePrediction(machine?.id);
  const live = useMachineEvents(machine?.id);

  const favourites = useFavourites();
  const toggleFav = useToggleFavourite();
  const isFavourite = !!favourites.data?.some((s) => s.id === id);

  const dist = useMemo(() => {
    if (!store.data) return undefined;
    if (fix) return distanceM(fix.location, store.data.location);
    return store.data.distanceM ?? listed?.distanceM;
  }, [store.data, fix, listed]);
  const walkMin = useMemo(() => {
    if (!store.data) return undefined;
    if (store.data.walkMin != null) return store.data.walkMin;
    if (!fix && listed?.walkMin != null) return listed.walkMin;
    return dist != null ? walkMinutes(dist) : undefined;
  }, [store.data, dist, fix, listed]);

  const current = status.data ?? machine?.status;
  const display: DisplayStatus = current?.status ?? "UNKNOWN";

  const share = async () => {
    const s = store.data;
    if (!s) return;
    const url = window.location.href;
    const text = `${s.name}, ${s.address} — Zwrotka`;
    try {
      if (navigator.share) await navigator.share({ title: s.name, text, url });
      else await navigator.clipboard?.writeText(`${text} ${url}`);
    } catch {
      // share sheet dismissed
    }
  };

  const report = () =>
    machine && store.data && navigate(`/report/${machine.id}?store=${encodeURIComponent(store.data.id)}`);

  return {
    store,
    feed,
    stores,
    online,
    machine,
    machineIdx,
    setMachineIdx,
    current,
    display,
    history,
    prediction,
    live,
    dist,
    walkMin,
    isFavourite,
    toggleFavourite: () =>
      store.data && toggleFav.mutate({ storeId: store.data.id, favourite: !isFavourite }),
    share,
    report,
  };
}

export type StoreDetailsModel = ReturnType<typeof useStoreDetails>;

/** Loading / not-found state while `model.store.data` is missing. */
export function StoreDetailsPending({ model, onBack }: { model: StoreDetailsModel; onBack: () => void }) {
  if (model.store.isLoading) return <Loading />;
  return (
    <>
      <ErrorState message="Nie znaleziono sklepu." onRetry={() => void model.store.refetch()} />
      <Button variant="ghost" onClick={onBack}>
        Wróć
      </Button>
    </>
  );
}

/** Distance · walking time · machine count. */
export function storeMeta(model: StoreDetailsModel): string {
  const s = model.store.data;
  if (!s) return "";
  return [
    model.dist != null ? distanceLabel(model.dist) : null,
    model.walkMin != null ? `${model.walkMin} min pieszo` : null,
    machineCountLabel(s.machines.length),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Chain mark + chain name + opening hours. */
export function StoreChainLine({ store }: { store: StoreDetail }) {
  return (
    <div className="sd__chain">
      <BrandMark {...markProps(store)} tile size={26} />
      <span>
        {chainName(store)} · {openingLabel(store)}
      </span>
    </div>
  );
}

export function StoreActions({ model }: { model: StoreDetailsModel }) {
  const s = model.store.data;
  if (!s) return null;
  return (
    <>
      <Button
        className="zw-btn zw-btn--soft"
        variant="secondary"
        icon="navigate"
        href={directionsHref(s.location)}
        target="_blank"
        rel="noopener noreferrer"
      >
        Prowadź
      </Button>
      <Button
        className="zw-btn zw-btn--grow"
        disabled={!model.machine || !model.online}
        title={!model.online ? "Zgłoszenia wymagają połączenia z internetem" : undefined}
        onClick={model.report}
      >
        {`Zgłoś status · +${REPORT_POINTS} pkt`}
      </Button>
    </>
  );
}

export function FavouriteButton({ model, size }: { model: StoreDetailsModel; size: number }) {
  return (
    <IconButton
      icon="star"
      label={model.isFavourite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}
      aria-pressed={model.isFavourite}
      size={size}
      onClick={model.toggleFavourite}
    />
  );
}

export interface StoreDetailsBodyProps {
  model: StoreDetailsModel;
  /** Title + meta at the top (the sheet shows them in its header instead). */
  showTitle?: boolean;
  /** Address line and accepted-container tiles (the laptop card omits them). */
  full?: boolean;
  /** Opens another store (the "nearest working" suggestion). */
  onOpenStore: (id: string) => void;
}

/** Status, extras, machines, accepted containers, nearest working alternative and 24 h history. */
export function StoreDetailsBody({
  model,
  showTitle = true,
  full = true,
  onOpenStore,
}: StoreDetailsBodyProps) {
  const s = model.store.data;
  if (!s) return null;
  const { current, display, history, live, feed, stores } = model;
  const tone = statusTone(display);
  const confidence = current ? confidenceLabel(current.confidence, display) : null;
  const confirmed = display === "UNKNOWN" ? null : confirmedLabel(current?.confirmedAt);
  // Fill level only from telemetry, never invented; prediction hidden for insufficient_data.
  const fill = current ? fillLabel(current) : null;
  const predict = predictionText(model.prediction.data, display);
  const refill = refillTime(model.prediction.data, display);
  const accepts = new Set(model.machine?.accepts ?? []);
  const alternative = display === "WORKING" ? undefined : nearestWorking(stores, feed, s.id);

  return (
    <div className="sd">
      {showTitle ? (
        <>
          <div>
            <StoreChainLine store={s} />
          </div>
          <div>
            <h1 className="sd__title">{s.name}</h1>
            <p className="sd__meta">{storeMeta(model)}</p>
            {full ? <p className="sd__meta">{s.address}</p> : null}
          </div>
        </>
      ) : null}

      <section
        className={`sd__status ${toneClass(tone)}`}
        aria-label={[statusLabel(display), confirmed, confidence ? `${confidence} pewności` : null]
          .filter(Boolean)
          .join(", ")}
        aria-live="polite"
      >
        <span className="sd__status-icon" aria-hidden="true">
          <Icon name={STATUS_ICON[display]} size={22} strokeWidth={2.5} />
        </span>
        <div className="sd__status-body">
          <p
            className="sd__status-title"
            style={display === "UNKNOWN" ? { color: "var(--bm-text)" } : undefined}
          >
            {display === "UNKNOWN" ? "Brak danych" : statusLabel(display)}
          </p>
          <span className="sd__status-sub">{confirmed ?? "Za mało aktualnych zgłoszeń"}</span>
        </div>
        {refill ? (
          <div className="sd__status-side">
            {refill}
            <small>uzupełnienie</small>
          </div>
        ) : confidence ? (
          <div className="sd__status-side">
            {confidence}
            <small>pewności</small>
          </div>
        ) : null}
      </section>

      {current?.queue || fill || predict || live === "live" ? (
        <div className="sd__extra">
          {current?.queue || fill || live === "live" ? (
            <div className="sd__badges">
              {current?.queue ? <StatusBadge label="Kolejka" tone="warning" /> : null}
              {fill ? <StatusBadge label={fill} tone="info" /> : null}
              {live === "live" ? <StatusBadge label="Na żywo" tone="success" /> : null}
            </div>
          ) : null}
          {predict ? (
            <p className="sd__predict">
              <Icon name="clock" size={16} />
              {predict}
            </p>
          ) : null}
        </div>
      ) : null}

      <MachineList
        store={s}
        feed={feed}
        selectedIdx={model.machineIdx}
        selectedStatus={display}
        onSelect={model.setMachineIdx}
      />

      {full ? (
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
      ) : null}

      {alternative ? (
        <button type="button" className="sd__alt" onClick={() => onOpenStore(alternative.id)}>
          <span className="sd__alt-icon" aria-hidden="true">
            <Icon name="zap" size={20} />
          </span>
          <span className="sd__alt-body">
            <small>Najbliższy działający</small>
            <strong>
              {chainName(alternative)}, {alternative.name}
              {storeWalkMin(alternative) != null ? ` · ${storeWalkMin(alternative)} min` : ""}
            </strong>
          </span>
          <Icon name="chevronRight" size={22} />
        </button>
      ) : null}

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
    </div>
  );
}

function MachineList({
  store,
  feed,
  selectedIdx,
  selectedStatus,
  onSelect,
}: {
  store: StoreDetail;
  feed: FeedIndex;
  selectedIdx: number;
  selectedStatus: DisplayStatus;
  onSelect: (i: number) => void;
}): ReactNode {
  if (store.machines.length === 0) return null;
  return (
    <section aria-labelledby="sd-machines">
      <h2 className="sd__section-title" id="sd-machines">
        Automaty w sklepie
      </h2>
      <div className="sd__machines" role="group" aria-label="Automaty w sklepie">
        {store.machines.map((m, i) => {
          const st: DisplayStatus =
            i === selectedIdx ? selectedStatus : (feed.get(m.id)?.status ?? m.status.status);
          return (
            <button
              key={m.id}
              type="button"
              className="sd__machine"
              aria-pressed={store.machines.length > 1 ? i === selectedIdx : undefined}
              onClick={() => onSelect(i)}
            >
              <span className="sd__machine-icons" aria-hidden="true">
                {ACCEPTS.filter((a) => m.accepts.includes(a.type)).map((a) => (
                  <Icon key={a.type} name={a.icon} size={20} />
                ))}
              </span>
              <span className="sd__machine-body">
                <strong>Automat {i + 1}</strong>
                <span>{acceptsText(m.accepts)}</span>
              </span>
              <StatusBadge label={statusLabel(st)} tone={statusTone(st)} />
            </button>
          );
        })}
      </div>
    </section>
  );
}
