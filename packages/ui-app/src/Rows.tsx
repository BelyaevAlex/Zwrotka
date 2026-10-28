import type { HTMLAttributes, ReactNode } from "react";
import { cx, type Tone } from "./cx";
import { Icon, type IconName } from "./Icon";
import { IconTile } from "./IconTile";
import "./list.css";

export function Group({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={cx("bm-group", className)} />;
}

export interface SectionHeaderProps {
  title: string;
  trailing?: string;
  onTrailingClick?: () => void;
  id?: string;
}

export function SectionHeader({ title, trailing, onTrailingClick, id }: SectionHeaderProps) {
  return (
    <div className="bm-section">
      <h2 className="bm-section__title" id={id}>
        {title}
      </h2>
      {trailing ? (
        onTrailingClick ? (
          <button type="button" className="bm-section__trailing" onClick={onTrailingClick}>
            {trailing}
          </button>
        ) : (
          <span className="bm-section__trailing">{trailing}</span>
        )
      ) : null}
    </div>
  );
}

export interface SwitchRowProps {
  title: string;
  description?: string;
  icon?: IconName;
  tone?: Tone;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

/** Settings row with a switch. The whole row is the `role="switch"` control. */
export function SwitchRow({
  title,
  description,
  icon,
  tone = "success",
  checked,
  disabled,
  onChange,
}: SwitchRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className="bm-row"
      onClick={() => onChange(!checked)}
    >
      {icon ? <IconTile icon={icon} tone={tone} size={28} solid /> : null}
      <span className="bm-row__title">
        {title}
        {description ? <span className="bm-row__desc">{description}</span> : null}
      </span>
      <span className="bm-switch" aria-hidden="true" />
    </button>
  );
}

export interface NavRowProps {
  title: string;
  icon?: IconName;
  tone?: Tone;
  value?: string;
  onClick?: () => void;
  /** Renders a link instead of a button. */
  href?: string;
  trailing?: ReactNode;
}

export function NavRow({ title, icon, tone = "success", value, onClick, href, trailing }: NavRowProps) {
  const inner = (
    <>
      {icon ? <IconTile icon={icon} tone={tone} size={28} solid /> : null}
      <span className="bm-row__title">{title}</span>
      {value ? <span className="bm-row__value">{value}</span> : null}
      {trailing}
      <Icon name="chevronRight" size={16} className="bm-row__chevron" />
    </>
  );
  if (href) {
    return (
      <a className="bm-row" href={href} onClick={onClick}>
        {inner}
      </a>
    );
  }
  return (
    <button type="button" className="bm-row" onClick={onClick}>
      {inner}
    </button>
  );
}
