import { useEffect, useRef, type ComponentPropsWithoutRef } from "react";

export interface NumberTickerProps extends ComponentPropsWithoutRef<"span"> {
  value: number;
  startValue?: number;
  direction?: "up" | "down";
  /** Seconds to wait after the number scrolls into view. */
  delay?: number;
  decimalPlaces?: number;
}

/**
 * Counts to `value` once it scrolls into view, with a damped-spring feel (after Magic UI's
 * NumberTicker; plain React, no motion library). Screen readers get the final value; with
 * reduced motion or without IntersectionObserver the final value is shown at once.
 */
export function NumberTicker({
  value,
  startValue = 0,
  direction = "up",
  delay = 0,
  decimalPlaces = 0,
  className,
  ...props
}: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = direction === "down" ? value : startValue;
  const to = direction === "down" ? startValue : value;
  const format = (n: number) =>
    new Intl.NumberFormat("pl-PL", {
      minimumFractionDigits: decimalPlaces,
      maximumFractionDigits: decimalPlaces,
    }).format(n);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || typeof IntersectionObserver === "undefined") {
      el.textContent = format(to);
      return;
    }
    el.textContent = format(from);
    let raf = 0;
    let timer = 0;
    const run = () => {
      const t0 = performance.now();
      const duration = 1600;
      const tick = (now: number) => {
        const t = Math.min(1, (now - t0) / duration);
        // Critically damped spring: fast start, long soft settle (no overshoot).
        const eased = 1 - (1 + 6 * t) * Math.exp(-6 * t);
        const k = t === 1 ? 1 : eased;
        el.textContent = format(Number((from + (to - from) * k).toFixed(decimalPlaces)));
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        timer = window.setTimeout(run, delay * 1000);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
    // `format` depends only on decimalPlaces, which is already a dependency.
  }, [from, to, delay, decimalPlaces]);

  return (
    <span className={`zw-ticker ${className ?? ""}`} {...props}>
      <span aria-hidden="true" ref={ref}>
        {format(to)}
      </span>
      <span className="zw-sr">{format(to)}</span>
    </span>
  );
}
