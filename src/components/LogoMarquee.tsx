import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import { cx } from "../utils";

export type LogoMarqueeProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
  /** Logos (img, svg or text). Each item gets its own key from its index. */
  items: ReactNode[];
  /** Small caption above the strip. */
  label?: ReactNode;
  /** Seconds for one full loop. Higher = slower. */
  duration?: number;
  /** Space between logos in px. */
  gap?: number;
  /** Width of the edge fade, in % of the strip. */
  fade?: number;
  reverse?: boolean;
  pauseOnHover?: boolean;
};

/**
 * Infinite, seamless logo strip. The list is rendered twice and the track moves by
 * exactly one copy, so the loop has no jump. Edge fades use an alpha mask, so they work
 * on any background. Stops for users with `prefers-reduced-motion`.
 */
export function LogoMarquee({
  items,
  label,
  duration = 30,
  gap = 80,
  fade = 15,
  reverse,
  pauseOnHover = true,
  className,
  style,
  ...rest
}: LogoMarqueeProps) {
  const vars = {
    "--bm-marquee-duration": `${duration}s`,
    "--bm-marquee-gap": `${gap}px`,
    "--bm-marquee-fade": `${fade}%`,
    ...style,
  } as CSSProperties;

  const group = (hidden: boolean) => (
    <ul className="bm-marquee__group" aria-hidden={hidden || undefined}>
      {items.map((item, i) => (
        <li className="bm-marquee__item" key={i}>
          {item}
        </li>
      ))}
    </ul>
  );

  return (
    <div
      className={cx("bm-marquee", reverse && "bm-marquee--reverse", pauseOnHover && "bm-marquee--pause", className)}
      style={vars}
      {...rest}
    >
      {label && <span className="bm-marquee__label">{label}</span>}
      <div className="bm-marquee__viewport">
        <div className="bm-marquee__track">
          {group(false)}
          {group(true)}
        </div>
      </div>
    </div>
  );
}
