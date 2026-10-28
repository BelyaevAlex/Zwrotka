import type { Tone } from "./cx";

export interface ChartBar {
  /** 0–1, relative height. */
  value: number;
  tone: Tone | "idle";
}

export interface BarChart24hProps {
  bars: readonly ChartBar[];
  labels?: readonly string[];
  label: string;
  height?: number;
}

const TONE_VAR: Record<Tone | "idle", string> = {
  success: "var(--bm-success)",
  accent: "var(--bm-accent)",
  warning: "var(--bm-warning)",
  danger: "var(--bm-danger)",
  info: "var(--bm-info)",
  teal: "var(--bm-teal)",
  neutral: "var(--bm-idle)",
  idle: "var(--bm-idle)",
};

/** "Ostatnie 24 h" bar chart drawn in SVG; bar height ∝ report count, colour = dominant status. */
export function BarChart24h({ bars, labels = [], label, height = 44 }: BarChart24hProps) {
  const n = Math.max(1, bars.length);
  const gap = 2;
  const w = 10;
  const width = n * w + (n - 1) * gap;
  return (
    <figure style={{ margin: 0 }}>
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        width="100%"
        height={height}
      >
        {bars.map((b, i) => {
          const h = Math.max(6, Math.round(Math.min(1, Math.max(0, b.value)) * height));
          return (
            <rect
              key={i}
              data-testid="bar"
              x={i * (w + gap)}
              y={height - h}
              width={w}
              height={h}
              rx={2}
              style={{ fill: TONE_VAR[b.tone] }}
            />
          );
        })}
      </svg>
      {labels.length ? (
        <figcaption
          aria-hidden="true"
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginTop: 6,
            color: "var(--bm-muted)",
            fontSize: 11,
          }}
        >
          {labels.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </figcaption>
      ) : null}
    </figure>
  );
}
