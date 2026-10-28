import type { FilterKey } from "../lib/filters";
import { Icon, IconButton } from "@bottlemap/ui-app";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useNearbyStores, useStoreSearch } from "../api/queries";
import { useStatusFeed } from "../api/statusFeed";
import { Empty, ErrorState, Loading } from "../components/States";
import { StoreRow } from "../components/StoreRow";
import { useLocation } from "../location/LocationProvider";

const NO_FILTERS: readonly FilterKey[] = [];

/**
 * "Skąd idziesz?" — the user names the place they are setting out from (an address, or their
 * current position) and gets the closest machines to that point, instead of looking up one
 * store by its address.
 *
 * There is no geocoder in the stack yet, so the typed text is resolved through the store
 * search and the best match's coordinates become the starting point. Once bottle machines are
 * in the database that resolution step is the only part that has to change — the nearby query
 * below already answers "what is closest to here".
 */
export default function SearchScreen() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [fromMyLocation, setFromMyLocation] = useState(false);
  const { fix, permission, request } = useLocation();
  const { feed } = useStatusFeed();

  useEffect(() => {
    const t = setTimeout(() => setQuery(text), 250);
    return () => clearTimeout(t);
  }, [text]);

  const typed = query.trim();
  // Only one of the two ways of naming the starting point is active at a time.
  const matches = useStoreSearch(fromMyLocation ? "" : typed, fix?.location ?? null);
  const match = fromMyLocation ? undefined : matches.data?.[0];
  const origin = fromMyLocation ? (fix?.location ?? null) : (match?.location ?? null);
  const nearby = useNearbyStores(origin, NO_FILTERS);

  const typedEnough = typed.length >= 2;

  async function startFromMyLocation() {
    setText("");
    setQuery("");
    setFromMyLocation(true);
    if (!fix) await request();
  }

  function onType(value: string) {
    setText(value);
    if (value) setFromMyLocation(false);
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
            aria-label="Wpisz miejsce startu — ulicę lub adres"
            enterKeyHint="search"
          />
        </label>
        <IconButton icon="close" label="Zamknij wyszukiwanie" flat size={40} onClick={() => navigate(-1)} />
      </form>

      <button
        type="button"
        className="pill-button"
        aria-pressed={fromMyLocation}
        onClick={() => void startFromMyLocation()}
      >
        <Icon name="locate" size={18} />
        Startuję z mojej lokalizacji
      </button>

      {origin ? (
        <p className="muted small" style={{ margin: 0 }} aria-live="polite">
          {fromMyLocation ? "Start: Twoja lokalizacja" : `Start: ${match!.address}`} · najbliższe automaty
        </p>
      ) : null}

      <div className="stack" style={{ gap: 4 }} aria-live="polite">
        {renderResults()}
      </div>
    </main>
  );

  function renderResults() {
    if (fromMyLocation && !fix) {
      return (
        <Empty
          message={
            permission === "denied"
              ? "Lokalizacja jest zablokowana — wpisz adres, skąd idziesz."
              : "Ustalamy Twoją lokalizację…"
          }
        />
      );
    }

    // Resolving the typed text into a starting point.
    if (!fromMyLocation) {
      if (!typedEnough) {
        return <Empty message="Wpisz, skąd idziesz, np. „Piotrkowska 10” — pokażemy najbliższe automaty." />;
      }
      if (matches.isLoading) return <Loading label="Szukamy tego miejsca…" />;
      if (matches.isError) return <ErrorState onRetry={() => void matches.refetch()} />;
      if (!match) return <Empty message="Nie rozpoznaliśmy tego miejsca. Spróbuj innego adresu." />;
    }

    if (nearby.isLoading) return <Loading label="Szukamy najbliższych automatów…" />;
    if (nearby.isError) return <ErrorState onRetry={() => void nearby.refetch()} />;
    if ((nearby.data?.length ?? 0) === 0) {
      return <Empty message="W pobliżu tego miejsca nie ma jeszcze żadnego automatu." />;
    }
    return nearby.data!.map((s) => (
      <StoreRow
        key={s.id}
        store={s}
        feed={feed}
        onClick={() => navigate(`/store/${s.id}`, { replace: true })}
      />
    ));
  }
}
