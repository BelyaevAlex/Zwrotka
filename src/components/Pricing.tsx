import { useId } from "react";
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import { cx } from "../utils";
import { Card } from "./Card";
import { IconCheck, IconX } from "./icons";

/* ---------- PricingCard ---------- */

export type PricingCardProps = Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
  name: ReactNode;
  description?: ReactNode;
  /** e.g. "0 USD" or "$12". */
  price: ReactNode;
  /** e.g. "/month". */
  period?: ReactNode;
  /** Call to action, usually `<Button variant="white">`. */
  cta?: ReactNode;
  /** `highlight` uses the gradient card for the recommended plan. */
  variant?: "default" | "highlight";
  /** Middle slot: a `<Stat>` row, a `<RangeSlider>`, anything. */
  children?: ReactNode;
};

/** Plan card: name and description on top, a custom panel, then price and CTA. */
export function PricingCard({ name, description, price, period, cta, variant = "default", children, className, ...rest }: PricingCardProps) {
  return (
    <Card variant={variant === "highlight" ? "gradient" : "solid"} padding="lg" className={cx("bm-pricing", className)} {...rest}>
      <div className="bm-pricing__head">
        <h3 className="bm-pricing__name">{name}</h3>
        {description && <p className="bm-pricing__desc">{description}</p>}
      </div>
      {children}
      <div className="bm-pricing__footer">
        <div className="bm-pricing__price">
          <span className="bm-pricing__amount">{price}</span>
          {period && <span className="bm-pricing__period">{period}</span>}
        </div>
        {cta}
      </div>
    </Card>
  );
}

/* ---------- Stat ---------- */

export type StatProps = HTMLAttributes<HTMLDivElement> & { value: ReactNode; label: ReactNode };

export function Stat({ value, label, className, ...rest }: StatProps) {
  return (
    <div className={cx("bm-stat", className)} {...rest}>
      <span className="bm-stat__value">{value}</span>
      <span className="bm-stat__label">{label}</span>
    </div>
  );
}

/** Horizontal row of `<Stat>` items. */
export function StatRow({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx("bm-stats", className)} {...rest} />;
}

/* ---------- RangeSlider ---------- */

export type RangeSliderProps = {
  /** Labels for each stop, e.g. [1, 2, 3, 5, 10]. */
  steps: ReactNode[];
  /** Index of the selected step. */
  value: number;
  onChange: (index: number) => void;
  /** Accessible name, e.g. "Number of servers". */
  label: string;
  className?: string;
};

/** Stepped slider with tick labels, built on a native range input (keyboard friendly). */
export function RangeSlider({ steps, value, onChange, label, className }: RangeSliderProps) {
  const id = useId();
  const max = Math.max(steps.length - 1, 1);
  const progress = `${(value / max) * 100}%`;
  return (
    <div className={cx("bm-range", className)}>
      <div className="bm-range__ticks" aria-hidden="true">
        {steps.map((step, i) => (
          <span key={i} className="bm-range__tick" data-active={i === value}>
            {step}
          </span>
        ))}
      </div>
      <input
        id={id}
        className="bm-range__input"
        type="range"
        min={0}
        max={max}
        step={1}
        value={value}
        aria-label={label}
        aria-valuetext={typeof steps[value] === "string" || typeof steps[value] === "number" ? String(steps[value]) : undefined}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--bm-range-progress": progress } as CSSProperties}
      />
    </div>
  );
}

/* ---------- FeatureList ---------- */

export type FeatureItem = {
  label: ReactNode;
  /** `false` renders a muted ✕ item (not included in this plan). */
  included?: boolean;
  /** Optional badge next to the label, e.g. `<Badge tone="new">New</Badge>`. */
  badge?: ReactNode;
};

export type FeatureListProps = HTMLAttributes<HTMLUListElement> & {
  items: FeatureItem[];
  columns?: 1 | 2;
};

/** ✓ / ✕ list of plan features. */
export function FeatureList({ items, columns = 2, className, ...rest }: FeatureListProps) {
  return (
    <ul className={cx("bm-features", columns === 2 && "bm-features--2", className)} {...rest}>
      {items.map((item, i) => {
        const included = item.included !== false;
        return (
          <li key={i} className="bm-features__item" data-included={included}>
            {included ? <IconCheck size={16} /> : <IconX size={16} />}
            <span className="bm-features__label">
              {!included && <span className="bm-sr-only">Not included: </span>}
              {item.label}
              {item.badge}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- LimitsTable ---------- */

export type LimitRow = { label: ReactNode; value: ReactNode };

export type LimitsTableProps = HTMLAttributes<HTMLDListElement> & {
  rows: LimitRow[];
  /** Color values in the success color, e.g. for the paid plan. */
  highlight?: boolean;
};

/** Label / value pairs, e.g. "Custom commands — 100". */
export function LimitsTable({ rows, highlight, className, ...rest }: LimitsTableProps) {
  return (
    <dl className={cx("bm-limits", className)} {...rest}>
      {rows.map((row, i) => (
        <div className="bm-limits__row" key={i}>
          <dt>{row.label}</dt>
          <dd data-highlight={highlight}>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
