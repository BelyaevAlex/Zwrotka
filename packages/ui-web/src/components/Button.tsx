import { forwardRef } from "react";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "../utils";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "white" | "discord";
export type ButtonSize = "sm" | "md" | "lg";

type ButtonOwnProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Icon rendered before the label. */
  leftIcon?: ReactNode;
  /** Icon rendered after the label. */
  rightIcon?: ReactNode;
  /** Stretch to the width of the parent. */
  fullWidth?: boolean;
  /** Fully rounded corners. The `white` variant is always a pill. */
  pill?: boolean;
  children?: ReactNode;
};

export type ButtonAsButton = ButtonOwnProps & ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined };
export type ButtonAsLink = ButtonOwnProps & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };
/** Renders a `<button>`, or an `<a>` when `href` is set. */
export type ButtonProps = ButtonAsButton | ButtonAsLink;

export const Button = forwardRef<HTMLButtonElement | HTMLAnchorElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", leftIcon, rightIcon, fullWidth, pill, className, children, ...rest },
  ref,
) {
  const classes = cx(
    "bm-btn",
    `bm-btn--${variant}`,
    size !== "md" && `bm-btn--${size}`,
    fullWidth && "bm-btn--full",
    pill && "bm-btn--pill",
    className,
  );
  const content = (
    <>
      {leftIcon}
      {children}
      {rightIcon}
    </>
  );

  if (rest.href !== undefined) {
    return (
      <a ref={ref as React.Ref<HTMLAnchorElement>} className={classes} {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)}>
        {content}
      </a>
    );
  }
  const { type = "button", ...buttonProps } = rest as ButtonHTMLAttributes<HTMLButtonElement>;
  return (
    <button ref={ref as React.Ref<HTMLButtonElement>} type={type} className={classes} {...buttonProps}>
      {content}
    </button>
  );
});
