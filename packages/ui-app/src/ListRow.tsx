import type { ReactNode } from "react";
import { cx } from "./cx";
import "./list.css";

export interface ListRowProps {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  value?: string;
  accessory?: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  "aria-label"?: string;
  className?: string;
}

/** Store row: leading mark, title/subtitle, trailing value and status accessory. */
export function ListRow({
  title,
  subtitle,
  leading,
  value,
  accessory,
  selected,
  onClick,
  className,
  ...aria
}: ListRowProps) {
  const body = (
    <>
      {leading}
      <span className="bm-listrow__body">
        <span className="bm-listrow__title" style={{ display: "block" }}>
          {title}
        </span>
        {subtitle ? (
          <span className="bm-listrow__subtitle" style={{ display: "block" }}>
            {subtitle}
          </span>
        ) : null}
      </span>
      {value || accessory ? (
        <span className="bm-listrow__trailing">
          {value ? <span className="bm-listrow__value">{value}</span> : null}
          {accessory}
        </span>
      ) : null}
    </>
  );
  if (!onClick) {
    return <div className={cx("bm-listrow", className)}>{body}</div>;
  }
  return (
    <button
      type="button"
      className={cx("bm-listrow", className)}
      aria-current={selected ? "true" : undefined}
      aria-label={aria["aria-label"]}
      onClick={onClick}
    >
      {body}
    </button>
  );
}
