import type { LatLng } from "@bottlemap/contracts";
import { Icon, IconButton, ListRow } from "@bottlemap/ui-app";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useGeocode, useNearbyStores } from "../api/queries";
import { useStatusFeed } from "../api/statusFeed";
import { Empty, ErrorState, Loading } from "../components/States";
import { StoreRow } from "../components/StoreRow";
import type { FilterKey } from "../lib/filters";
import { useLocation } from "../location/LocationProvider";

const NO_FILTERS: readonly FilterKey[] = [];

/** The place the user is setting out from, once they have settled on one. */
interface Origin {
  label: string;
  location: LatLng;
}

/**
 * "Skąd idziesz?" — the user names the place they are setting out from and gets the machines
 * closest to it, instead of looking up one store by its address.
 *
 * The starting point is resolved through /v1/geocode (the state address register), so any
 * address in Poland works, not only streets that already have a machine on them. Picking from
 * the suggestions is explicit: "Nowa Wieś 1" exists in dozens of gminas, and silently guessing
 * one would quietly measure distances from the wrong village.
 */
export default function SearchScreen() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [origin, setOrigin] = useState<Origin | null>(null);
  const { fix, permission, request } = useLocation();
  const { feed } = useStatusFeed();

  useEffect(() => {
    const t = setTimeout(() => setQuery(text), 250);
    return () => clearTimeout(t);
  }, [text]);

  // Suggestions are only wanted while the user is still choosing.
  const suggestions = useGeocode(origin ? "" : query);
  const nearby = useNearbyStores(origin?.location ?? null, NO_FILTERS);

  const typedEnough = query.trim().length >= 2;

  function onType(value: string) {
    setText(value);
    setOrigin(null);
  }

  async function startFromMyLocation() {
    const fresh = fix ?? (await request());
    if (!fresh) return;
    setText("");
    setQuery("");
    setOrigin({ label: "Twoja lokalizacja", location: fresh.location });
  }

  return (
    <main className="page" style={{ gap: 16 }}>
      <form role="search" className="row" style={{ gap: 12 }} onSubmit={(e) => e.preventDefault()}>
        <label className="pill-button" style={{ flex: 1, cursor: "text" }}>
          <Icon name="search" size={18} />
          <input
            className="search-input"
            type="search"
            autoFocus
            value={text}
            onChange={(e) => onType(e.target.value)}
            placeholder="Skąd idziesz?"
            aria-label="Wpisz miejsce startu — adres w Polsce"
            enterKeyHint="search"
          />
        </label>
        <IconButton icon="close" label="Zamknij wyszukiwanie" flat size={40} onClick={() => navigate(-1)} />
      </form>

      <button type="button" className="pill-button" onClick={() => void startFromMyLocation()}>
        <Icon name="locate" size={18} />
        Startuję z mojej lokalizacji
      </button>

      {origin ? (
        <p className="muted small" style={{ margin: 0 }} aria-live="polite">
          Start: {origin.label} · najbliższe automaty
        </p>
      ) : permission === "denied" ? (
        <p className="muted small" style={{ margin: 0 }}>
          Lokalizacja jest zablokowana w przeglądarce — wpisz adres, skąd idziesz.
        </p>
      ) : null}

      <div className="stack" style={{ gap: 4 }} aria-live="polite">
        {origin ? renderNearby() : renderSuggestions()}
      </div>
    </main>
  );

  function renderSuggestions() {
    if (!typedEnough) {
      return <Empty message="Wpisz, skąd idziesz, np. „Jurowiecka 1, Białystok”." />;
    }
    if (suggestions.isLoading) return <Loading label="Szukamy adresu…" />;
    if (suggestions.isError) return <ErrorState onRetry={() => void suggestions.refetch()} />;
    const items = suggestions.data ?? [];
    if (items.length === 0) {
      return <Empty message="Nie znaleźliśmy takiego adresu. Sprawdź nazwę ulicy i miasto." />;
    }
    return items.map((a) => (
      <ListRow
        key={`${a.label}-${a.location.lat}-${a.location.lng}`}
        leading={<Icon name="pin" size={20} />}
        title={a.label}
        subtitle="Wybierz, aby zobaczyć najbliższe automaty"
        onClick={() => {
          setText(a.label);
          setOrigin({ label: a.label, location: a.location });
        }}
        aria-label={`Start z ${a.label}`}
      />
    ));
  }

  function renderNearby() {
    if (nearby.isLoading) return <Loading label="Szukamy najbliższych automatów…" />;
    if (nearby.isError) return <ErrorState onRetry={() => void nearby.refetch()} />;
    const items = nearby.data ?? [];
    if (items.length === 0) {
      return <Empty message="W pobliżu tego miejsca nie ma jeszcze żadnego automatu." />;
    }
    return items.map((s) => (
      <StoreRow
        key={s.id}
        store={s}
        feed={feed}
        onClick={() => navigate(`/store/${s.id}`, { replace: true })}
      />
    ));
  }
}
