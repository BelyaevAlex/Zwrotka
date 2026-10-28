import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";
import { Icon } from "./Icon";
import "./controls.css";

export interface PointsPillProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: "floating" | "soft";
}

/** "1 240 pkt" pill. A button when clickable, otherwise a plain label. */
export function PointsPill({
  label,
  variant = "floating",
  onClick,
  className,
  type,
  ...rest
}: PointsPillProps) {
  const cls = cx("bm-pill", variant === "soft" && "bm-pill--soft", className);
  const inner = (
    <>
      {variant === "floating" ? (
        <span className="bm-pill__icon" aria-hidden="true">
          <Icon name="gift" size={16} />
        </span>
      ) : null}
      {label}
    </>
  );
  if (!onClick) {
    return (
      <span className={cls} {...(rest as object)}>
        {inner}
      </span>
    );
  }
  return (
    <button {...rest} type={type ?? "button"} onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}
