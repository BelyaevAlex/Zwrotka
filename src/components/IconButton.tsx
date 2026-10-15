import { forwardRef } from "react";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "../utils";

type IconButtonOwnProps = {
  /** Accessible name — icon-only buttons have no visible text. */
  "aria-label": string;
  icon: ReactNode;
  variant?: "subtle" | "ghost";
  size?: "sm" | "md";
};

export type IconButtonProps =
  | (IconButtonOwnProps & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & { href?: undefined })
  | (IconButtonOwnProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "aria-label"> & { href: string });

/** Square button holding a single icon (settings, Discord, close…). */
export const IconButton = forwardRef<HTMLButtonElement | HTMLAnchorElement, IconButtonProps>(function IconButton(
  { icon, variant = "subtle", size = "md", className, ...rest },
  ref,
) {
  const classes = cx("bm-icon-btn", `bm-icon-btn--${variant}`, size === "sm" && "bm-icon-btn--sm", className);
  if (rest.href !== undefined) {
    return (
      <a ref={ref as React.Ref<HTMLAnchorElement>} className={classes} {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)}>
        {icon}
      </a>
    );
  }
  const { type = "button", ...buttonProps } = rest as ButtonHTMLAttributes<HTMLButtonElement>;
  return (
    <button ref={ref as React.Ref<HTMLButtonElement>} type={type} className={classes} {...buttonProps}>
      {icon}
    </button>
  );
});
