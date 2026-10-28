import { Button } from "@bottlemap/ui-app";

export function Loading({ label = "Ładowanie…" }: { label?: string }) {
  return (
    <p role="status" style={{ color: "var(--bm-muted)", textAlign: "center", padding: 16, margin: 0 }}>
      {label}
    </p>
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
