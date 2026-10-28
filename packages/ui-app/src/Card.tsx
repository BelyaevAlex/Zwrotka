import type { HTMLAttributes } from "react";
import { cx, toneClass, type Tone } from "./cx";
import "./controls.css";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "surface" | "soft" | "muted" | "hero" | "outline";
  tone?: Tone;
}

export function Card({ variant = "surface", tone, className, ...rest }: CardProps) {
  return (
    <div
      {...rest}
      className={cx(
        "bm-card",
        variant !== "surface" && `bm-card--${variant}`,
        tone && toneClass(tone),
        className,
      )}
    />
  );
}
