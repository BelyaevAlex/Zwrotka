import type { ReactNode } from "react";
import { cx, toneClass, type Tone } from "./cx";
import { Icon, type IconName } from "./Icon";
import "./controls.css";

export interface BannerProps {
  icon?: IconName;
  tone?: Tone;
  children: ReactNode;
  action?: ReactNode;
  /** "status" (polite) by default; "alert" for errors. */
  role?: "status" | "alert";
  className?: string;
}

export function Banner({ icon, tone = "info", children, action, role = "status", className }: BannerProps) {
  return (
    <div role={role} className={cx("bm-banner", toneClass(tone), className)}>
      {icon ? <Icon name={icon} size={18} /> : null}
      <span className="bm-banner__text">{children}</span>
      {action}
    </div>
  );
}
