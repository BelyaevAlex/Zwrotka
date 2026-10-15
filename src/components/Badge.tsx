import type { HTMLAttributes } from "react";
import { cx } from "../utils";

export type BadgeTone = "new" | "pro" | "soon" | "neutral";

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone };

/** Small uppercase label: NEW, PRO, SOON… */
export function Badge({ tone = "neutral", className, ...rest }: BadgeProps) {
  return <span className={cx("bm-badge", `bm-badge--${tone}`, className)} {...rest} />;
}
