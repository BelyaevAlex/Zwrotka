import type { HTMLAttributes } from "react";
import { cx } from "../utils";

export type CardVariant = "solid" | "glass" | "gradient" | "inset";

export type CardProps = HTMLAttributes<HTMLDivElement> & {
  /**
   * - `solid`: dark surface
   * - `glass`: translucent panel with a soft glow at the bottom
   * - `gradient`: highlighted card (e.g. the recommended plan)
   * - `inset`: nested panel inside another card
   */
  variant?: CardVariant;
  padding?: "none" | "sm" | "md" | "lg";
};

export function Card({ variant = "solid", padding = "md", className, ...rest }: CardProps) {
  return <div className={cx("bm-card", `bm-card--${variant}`, `bm-card--pad-${padding}`, className)} {...rest} />;
}
