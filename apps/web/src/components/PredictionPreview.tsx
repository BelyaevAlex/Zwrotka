import { Card } from "@bottlemap/ui";

// Sample hour-of-week profile: share of evenings when a full machine was emptied within an hour.
const BARS = [18, 22, 35, 58, 71, 64, 40, 26];

export function PredictionPreview() {
  return (
    <Card variant="glass" padding="md" aria-label="Przykładowa prognoza opróżnienia">
      <p className="web-kicker">Prognoza na najbliższą godzinę</p>
      <p className="web-big">
        64% <span>szans, że pełny automat zostanie opróżniony</span>
      </p>
      <div className="web-bars" aria-hidden="true">
        {BARS.map((h, i) => (
          <span key={i} style={{ height: `${h}%` }} />
        ))}
      </div>
      <p className="web-muted">Na podstawie historii tego automatu z ostatnich 8 tygodni.</p>
    </Card>
  );
}
