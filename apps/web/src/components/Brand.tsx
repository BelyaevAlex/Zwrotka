import { zwrotkaIconUrl } from "@bottlemap/landing";

/** Zwrotka wordmark with the app icon. Uses no store-chain logo. */
export function Brand() {
  return (
    <span className="web-brand">
      <img src={zwrotkaIconUrl} alt="" width="26" height="26" className="web-brand-icon" />
      Zwrotka
    </span>
  );
}
