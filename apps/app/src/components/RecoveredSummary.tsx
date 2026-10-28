import { Icon } from "@bottlemap/ui-app";
import { useEffect, useState } from "react";
import { usePoints } from "../api/queries";
import { formatNumber } from "../lib/format";
import { plural } from "../lib/time";
import { formatAmount } from "../lib/vouchers";
import { VoucherIcon } from "./VoucherIcons";

/**
 * Average weight of a returned deposit container (mix of PET bottles, cans and glass), used only
 * for the "kg mniej śmieci" estimate: 373 containers ≈ 41 kg.
 */
export const AVG_CONTAINER_KG = 0.11;

export function wasteKg(containers: number): number {
  return Math.round(containers * AVG_CONTAINER_KG);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Counts from 0 up to `target` once, the first time it is known (ease-out, ~420 ms). Jumps
 * straight to the value with prefers-reduced-motion or where requestAnimationFrame is missing.
 */
export function useCountUp(target: number | undefined, durationMs = 420): number | undefined {
  const [shown, setShown] = useState<number | undefined>(undefined);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (target == null) return;
    if (done || prefersReducedMotion() || typeof requestAnimationFrame !== "function") {
      setShown(target);
      setDone(true);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(target * eased * 100) / 100);
      if (t < 1) frame = requestAnimationFrame(tick);
      else setDone(true);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs, done]);
  return shown;
}

/** "186,50" + "zł" split so the currency can be set smaller. */
function splitPln(n: number): [string, string] {
  return [formatAmount(n).replace(/\s?zł$/, ""), "zł"];
}

/**
 * Deposit recovered this year, with the account's return stats. Lives on the Bony screen as a
 * second block under the capture banner; `compact` trims the type and padding so it reads as a
 * summary beside the voucher library rather than a screen of its own.
 */
export function RecoveredSummary({ compact = false }: { compact?: boolean } = {}) {
  const points = usePoints();
  const year = new Date().getFullYear();
  const stats = points.data?.stats;
  const recovered = stats?.depositRecoveredPln;
  const counted = useCountUp(recovered);
  const [whole, currency] = splitPln(counted ?? recovered ?? 0);
  const containers = stats?.containersReturned;

  return (
    <section
      className={compact ? "wallet-hero wallet-hero--compact" : "wallet-hero"}
      aria-labelledby="recovered-summary-title"
    >
      <h2 id="recovered-summary-title" className="wallet-hero__label">
        Odzyskane w {year}
      </h2>
      <p className="wallet-hero__amount">
        {recovered != null ? (
          <>
            <span className="zw-sr-only">{formatAmount(recovered)}</span>
            <span aria-hidden="true">{whole}</span>
            <small aria-hidden="true">{currency}</small>
          </>
        ) : (
          <span aria-label="Wczytywanie">—</span>
        )}
      </p>
      <ul className="wallet-hero__tiles">
        <li>
          <Icon name="bottle" size={compact ? 16 : 18} />
          <strong>{containers != null ? formatNumber(containers) : "—"}</strong>
          <span>
            {containers != null ? plural(containers, "opakowanie", "opakowania", "opakowań") : "opakowania"}
          </span>
        </li>
        <li>
          <VoucherIcon name="leaf" size={compact ? 16 : 18} />
          <strong>{containers != null ? `${formatNumber(wasteKg(containers))} kg` : "—"}</strong>
          <span>mniej śmieci</span>
        </li>
        <li>
          <Icon name="gift" size={compact ? 16 : 18} />
          <strong>{points.data ? formatNumber(points.data.balance) : "—"}</strong>
          <span>pkt</span>
        </li>
      </ul>
    </section>
  );
}
