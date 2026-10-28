import { useEffect, useState } from "react";
import { Button } from "@bottlemap/ui-app";

/** After this long a loading indicator offers a reload (change api-hang-resilience). */
export const LOADING_SLOW_AFTER_MS = 10_000;

export function Loading({ label = "Ładowanie…" }: { label?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), LOADING_SLOW_AFTER_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <div role="status" style={{ color: "var(--bm-muted)", textAlign: "center", padding: 16 }}>
      <p style={{ margin: 0 }}>{slow ? "Długo to trwa… Sprawdź połączenie." : label}</p>
      {slow ? (
        <div style={{ marginTop: 12 }}>
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Odśwież
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function Empty({ message }: { message: string }) {
  return <p style={{ color: "var(--bm-muted)", textAlign: "center", padding: 16, margin: 0 }}>{message}</p>;
}

export function ErrorState({
  message = "Nie udało się pobrać danych.",
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div role="alert" style={{ textAlign: "center", padding: 16, color: "var(--bm-muted)" }}>
      <p style={{ margin: "0 0 8px" }}>{message}</p>
      {onRetry ? (
        <Button variant="ghost" size="sm" onClick={onRetry}>
          Spróbuj ponownie
        </Button>
      ) : null}
    </div>
  );
}
