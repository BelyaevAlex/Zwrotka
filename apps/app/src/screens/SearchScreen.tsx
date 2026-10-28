import { Icon, IconButton } from "@bottlemap/ui-app";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useStoreSearch } from "../api/queries";
import { useStatusFeed } from "../api/statusFeed";
import { Empty, ErrorState, Loading } from "../components/States";
import { StoreRow } from "../components/StoreRow";
import { useLocation } from "../location/LocationProvider";

/** "Dokąd z butelkami?" — search stores by street or address. */
export default function SearchScreen() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const { fix } = useLocation();
  const { feed } = useStatusFeed();
  const results = useStoreSearch(query, fix?.location ?? null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(text), 250);
    return () => clearTimeout(t);
  }, [text]);

  const ready = query.trim().length >= 2;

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
            onChange={(e) => setText(e.target.value)}
            placeholder="Dokąd z butelkami?"
            aria-label="Szukaj ulicy lub adresu"
            enterKeyHint="search"
          />
        </label>
        <IconButton icon="close" label="Zamknij wyszukiwanie" flat size={40} onClick={() => navigate(-1)} />
      </form>

      <div className="stack" style={{ gap: 4 }} aria-live="polite">
        {!ready ? (
          <Empty message="Wpisz nazwę ulicy, np. „Piotrkowska”." />
        ) : results.isLoading ? (
          <Loading />
        ) : results.isError ? (
          <ErrorState onRetry={() => void results.refetch()} />
        ) : (results.data?.length ?? 0) === 0 ? (
          <Empty message="Nie znaleźliśmy sklepu pod tym adresem." />
        ) : (
          results.data!.map((s) => (
            <StoreRow
              key={s.id}
              store={s}
              feed={feed}
              onClick={() => navigate(`/store/${s.id}`, { replace: true })}
            />
          ))
        )}
      </div>
    </main>
  );
}
