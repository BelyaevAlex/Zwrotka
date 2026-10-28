import { Card } from "@bottlemap/ui";

type Row = { store: string; status: string; tone: "ok" | "full" | "broken"; confidence: number; ago: string };

const ROWS: Row[] = [
  { store: "ul. Marszałkowska 84", status: "Działa", tone: "ok", confidence: 87, ago: "4 min temu" },
  { store: "ul. Grochowska 212", status: "Pełny", tone: "full", confidence: 72, ago: "12 min temu" },
  { store: "al. Krakowska 61", status: "Awaria", tone: "broken", confidence: 64, ago: "38 min temu" },
];

/** Illustrative status list (sample data, not live). */
export function StatusPreview() {
  return (
    <Card variant="glass" padding="sm" aria-label="Przykładowe statusy butelkomatów">
      <ul className="web-status-list">
        {ROWS.map((r) => (
          <li key={r.store}>
            <Card variant="inset" padding="sm" className="web-status-row">
              <span className={`web-dot web-dot--${r.tone}`} aria-hidden="true" />
              <span className="web-status-main">
                <b>{r.status}</b>
                <span>{r.store}</span>
              </span>
              <span className="web-status-meta">
                <b>{r.confidence}% pewności</b>
                <span>potwierdzone {r.ago}</span>
              </span>
            </Card>
          </li>
        ))}
      </ul>
    </Card>
  );
}
