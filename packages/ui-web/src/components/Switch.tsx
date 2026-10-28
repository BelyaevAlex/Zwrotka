import { useState } from "react";
import type { ButtonHTMLAttributes } from "react";
import { cx } from "../utils";

export type SwitchProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "role"> & {
  /** Controlled state. Leave undefined to let the switch manage itself. */
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
};

/** On/off toggle with `role="switch"`. Works controlled or uncontrolled. */
export function Switch({ checked, defaultChecked = false, onCheckedChange, className, onClick, ...rest }: SwitchProps) {
  const [internal, setInternal] = useState(defaultChecked);
  const isOn = checked ?? internal;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      className={cx("bm-switch", className)}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented) return;
        if (checked === undefined) setInternal(!isOn);
        onCheckedChange?.(!isOn);
      }}
      {...rest}
    />
  );
}
