import { cx, toneClass, type Tone } from "./cx";
import "./controls.css";

export interface StatusBadgeProps {
  label: string;
  tone: Tone;
  className?: string;
}

export function StatusBadge({ label, tone, className }: StatusBadgeProps) {
  return <span className={cx("bm-badge", toneClass(tone), className)}>{label}</span>;
}
