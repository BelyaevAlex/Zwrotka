/** Zwrotka sygnet (Figma "zw/Sygnet · Kolor") with the wordmark. */
export function ZwrotkaSygnet({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <path
        d="M68 0H28C12.536 0 0 12.536 0 28v40c0 15.464 12.536 28 28 28h40c15.464 0 28-12.536 28-28V28C96 12.536 83.464 0 68 0Z"
        fill="#3A36E8"
      />
      <path d="M66.4 33.6a25.9 25.9 0 1 1-40.7 3.1" stroke="#C8F04A" strokeWidth="8" strokeLinecap="round" />
      <path
        d="M35.2 28.3 32.1 42.8 20.7 31.4l14.5-3.1Z"
        fill="#C8F04A"
        stroke="#C8F04A"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M43 16h10v8l5 7.5v31a5 5 0 0 1-5 5H43a5 5 0 0 1-5-5v-31l5-7.5v-8Z" fill="#fff" />
      <path d="M52.5 40h-9a2 2 0 1 0 0 4h9a2 2 0 1 0 0-4Z" fill="#3A36E8" />
    </svg>
  );
}

export function ZwrotkaLogo({ size = 32 }: { size?: number }) {
  return (
    <span className="zw-logo-mark">
      <ZwrotkaSygnet size={size} />
      <span>zwrotka</span>
    </span>
  );
}
