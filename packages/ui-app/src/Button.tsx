import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";
import { Icon, type IconName } from "./Icon";
import "./controls.css";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost";

interface CommonProps {
  variant?: ButtonVariant;
  size?: "md" | "sm";
  icon?: IconName;
  loading?: boolean;
  block?: boolean;
  children: ReactNode;
}

export type ButtonProps = CommonProps & ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined };
export type LinkButtonProps = CommonProps &
  AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; disabled?: boolean };

function classes(p: CommonProps, className?: string) {
  return cx(
    "bm-btn",
    `bm-btn--${p.variant ?? "primary"}`,
    p.size === "sm" && "bm-btn--sm",
    p.block && "bm-btn--block",
    className,
  );
}

function content(p: CommonProps) {
  return (
    <>
      {p.loading ? (
        <span className="bm-spinner" aria-hidden="true" />
      ) : p.icon ? (
        <Icon name={p.icon} size={18} />
      ) : null}
      <span>{p.children}</span>
    </>
  );
}

/**
 * Primary action. Renders a `<button>`, or an `<a>` when `href` is given (navigation hand-off
 * links stay real links). A disabled link drops its href and is marked aria-disabled.
 */
export function Button(props: ButtonProps | LinkButtonProps) {
  if (props.href !== undefined) {
    const { variant, size, icon, loading, block, children, className, disabled, href, ...rest } =
      props as LinkButtonProps;
    const common = { variant, size, icon, loading, block, children };
    return (
      <a
        {...rest}
        href={disabled ? undefined : href}
        aria-disabled={disabled || undefined}
        className={classes(common, className)}
      >
        {content(common)}
      </a>
    );
  }
  const { variant, size, icon, loading, block, children, className, disabled, type, ...rest } =
    props as ButtonProps;
  const common = { variant, size, icon, loading, block, children };
  return (
    <button
      {...rest}
      type={type ?? "button"}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={classes(common, className)}
    >
      {content(common)}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  /** Required accessible name. */
  label: string;
  flat?: boolean;
  size?: number;
}

export function IconButton({
  icon,
  label,
  flat,
  size = 44,
  className,
  style,
  type,
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type ?? "button"}
      aria-label={label}
      title={label}
      className={cx("bm-iconbtn", flat && "bm-iconbtn--flat", className)}
      style={{ width: size, height: size, ...style }}
    >
      <Icon
        name={icon}
        size={Math.round(size * 0.45)}
        fill={rest["aria-pressed"] === true ? "currentColor" : "none"}
      />
    </button>
  );
}
