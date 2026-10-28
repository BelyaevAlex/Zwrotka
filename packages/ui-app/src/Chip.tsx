import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";
import { Icon, type IconName } from "./Icon";
import "./controls.css";

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> {
  label: string;
  icon?: IconName;
  selected?: boolean;
}

/** Toggle chip (filter). Exposes its state with aria-pressed. */
export function Chip({ label, icon, selected = false, className, type, ...rest }: ChipProps) {
  return (
    <button {...rest} type={type ?? "button"} aria-pressed={selected} className={cx("bm-chip", className)}>
      {icon ? <Icon name={icon} size={16} /> : null}
      {label}
    </button>
  );
}
