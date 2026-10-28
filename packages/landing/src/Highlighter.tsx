import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

export interface HighlighterProps {
  children: ReactNode;
  /** "underline": hand-drawn stroke under the text; "highlight": marker behind it. */
  action?: "underline" | "highlight";
  color?: string;
  /** Seconds to wait after the text scrolls into view. */
  delay?: number;
}

/**
 * Hand-drawn emphasis that draws itself when the text scrolls into view (after Magic UI's
 * Highlighter, without the rough-notation dependency). Static with reduced motion.
 */
export function Highlighter({
  children,
  action = "underline",
  color = "#FF9800",
  delay = 0.2,
}: HighlighterProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [on, setOn] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setOn(true);
      return;
    }
    let timer = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        timer = window.setTimeout(() => setOn(true), delay * 1000);
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, [delay]);

  return (
    <span
      ref={ref}
      className={`zw-hl zw-hl--${action}${on ? " is-on" : ""}`}
      style={{ "--zw-hl": color } as CSSProperties}
    >
      {action === "underline" ? (
        <svg className="zw-hl__stroke" viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden="true">
          <path d="M2 8.5c30-4 62-5.5 98-4.5 34 1 66 2.5 98 0.5" />
          <path d="M8 10.5c40-3 92-3.5 150-2" />
        </svg>
      ) : null}
      <span className="zw-hl__text">{children}</span>
    </span>
  );
}
