import { useEffect, useRef } from "react";

/**
 * Scroll reveal: elements with `data-reveal` inside the returned ref get `is-visible` when they
 * enter the viewport (the CSS animates them in). Without IntersectionObserver (tests, very old
 * browsers) or with reduced motion everything is shown at once.
 */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]"));
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (typeof IntersectionObserver === "undefined" || reduced) {
      items.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    root.classList.add("zw-reveal-on");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("is-visible");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return ref;
}
