/** BottleMap wordmark. Deliberately does not use any Żabka logo (see docs/compliance/brand-usage-checklist.md). */
export function Brand() {
  return (
    <span className="web-brand">
      <svg width="22" height="26" viewBox="0 0 22 26" aria-hidden="true">
        <path
          d="M11 0C4.9 0 0 4.8 0 10.8 0 18.4 11 26 11 26s11-7.6 11-15.2C22 4.8 17.1 0 11 0Z"
          fill="var(--bm-accent, #0485f7)"
        />
        <rect x="8.5" y="4.5" width="5" height="3" rx="1" fill="#fff" />
        <rect x="7" y="7.5" width="8" height="9" rx="2.5" fill="#fff" />
      </svg>
      BottleMap
    </span>
  );
}
