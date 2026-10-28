import type { CSSProperties } from "react";
import { cx, toneClass, type Tone } from "./cx";
import "./controls.css";

export interface ProgressBarProps {
  /** 0–1 */
  value: number;
  tone?: Tone;
  height?: number;
  /** Track colour override (e.g. on the hero card). */
  trackColor?: string;
  label?: string;
  className?: string;
}

export function ProgressBar({
  value,
  tone = "success",
  height = 8,
  trackColor,
  label,
  className,
}: ProgressBarProps) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  const style = {
    "--bm-progress-h": `${height}px`,
    ...(trackColor ? { "--bm-progress-track": trackColor } : {}),
  } as CSSProperties;
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
      className={cx("bm-progress", toneClass(tone), className)}
      style={style}
    >
      <div className="bm-progress__bar" style={{ width: `${pct}%` }} />
    </div>
  );
}
