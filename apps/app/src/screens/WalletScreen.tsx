import { Icon } from "@bottlemap/ui-app";
import { useEffect, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { usePoints } from "../api/queries";
import { VoucherCard } from "../components/VoucherCard";
import { VoucherIcon } from "../components/VoucherIcons";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { chainLetter, chainTileStyle } from "../lib/chains";
import { formatNumber } from "../lib/format";
import { plural } from "../lib/time";
import {
  activeVouchers,
  formatAmount,
  recentVouchers,
  shortDate,
  totalAmount,
  isExpired,
  useVouchers,
  type Voucher,
} from "../lib/vouchers";
import "./vouchers.css";

/**
 * Average weight of a returned deposit container (mix of PET bottles, cans and glass), used only
 * for the "kg mniej śmieci" estimate: 373 containers ≈ 41 kg.
 */
export const AVG_CONTAINER_KG = 0.11;

export function wasteKg(containers: number): number {
  return Math.round(containers * AVG_CONTAINER_KG);
}

function returnState(v: Voucher): string {
  if (v.usedAt) return "bon wykorzystany";
  if (isExpired(v)) return "bon przeterminowany";
  return "bon do wykorzystania";
}

const stagger = (i: number) => ({ "--bm-i": i }) as CSSProperties;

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
 * Portfel kaucji (Figma "Laptop · 04 Portfel kaucji"): deposit recovered this year with the
 * account's return stats, the vouchers still to spend and the latest returns (saved vouchers).
 */
export default function WalletScreen() {
  const desktop = useIsDesktop();
  const navigate = useNavigate();
  const points = usePoints();
  const vouchers = useVouchers();
  const active = activeVouchers(vouchers);
  const recent = recentVouchers(vouchers, 5);
  const year = new Date().getFullYear();
  const stats = points.data?.stats;
  const recovered = stats?.depositRecoveredPln;
  const counted = useCountUp(recovered);
  const [whole, currency] = splitPln(counted ?? recovered ?? 0);
  const containers = stats?.containersReturned;

  return (
    <div className={desktop ? "wallet wallet--desktop" : "wallet"}>
      <header className="zw-head bm-anim-up" style={stagger(0)}>
        <div>
          <h1 className="zw-head__title">Portfel kaucji</h1>
          <p className="zw-head__sub">Wszystko, co odzyskałaś z kaucji w {year}</p>
        </div>
        {desktop ? (
          <button type="button" className="bony-btn bony-btn--primary" onClick={() => navigate("/bony/nowy")}>
            <VoucherIcon name="scan" />
            Zeskanuj nowy bon
          </button>
        ) : (
          <button
            type="button"
            className="zw-head__icon"
            aria-label="Zeskanuj nowy bon"
            title="Zeskanuj nowy bon"
            onClick={() => navigate("/bony/nowy")}
          >
            <VoucherIcon name="scan" />
          </button>
        )}
      </header>

      <section className="wallet-hero bm-anim-up" style={stagger(1)} aria-labelledby="wallet-hero-title">
        <h2 id="wallet-hero-title" className="wallet-hero__label">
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
            <Icon name="bottle" size={18} />
            <strong>{containers != null ? formatNumber(containers) : "—"}</strong>
            <span>
              {containers != null ? plural(containers, "opakowanie", "opakowania", "opakowań") : "opakowania"}
            </span>
          </li>
          <li>
            <VoucherIcon name="leaf" size={18} />
            <strong>{containers != null ? `${formatNumber(wasteKg(containers))} kg` : "—"}</strong>
            <span>mniej śmieci</span>
          </li>
          <li>
            <Icon name="gift" size={18} />
            <strong>{points.data ? formatNumber(points.data.balance) : "—"}</strong>
            <span>pkt</span>
          </li>
        </ul>
      </section>

      <div className="wallet-columns">
        <section className="bony-card bm-anim-up" style={stagger(2)} aria-labelledby="wallet-vouchers-title">
          <div className="bony-card__head">
            <h2 id="wallet-vouchers-title">Bony do wykorzystania</h2>
            {active.length ? (
              <span className="bony-card__total">{formatAmount(totalAmount(active))}</span>
            ) : null}
          </div>
          {active.length ? (
            <div className="bony-list__items">
              {active.map((v, i) => (
                <VoucherCard key={v.id} voucher={v} index={i + 3} />
              ))}
            </div>
          ) : (
            <p className="bony-empty">
              Brak aktywnych bonów. <Link to="/bony/nowy">Zrób zdjęcie bonu</Link>, a pokażemy jego kod przy
              kasie.
            </p>
          )}
        </section>

        <section
          className="bony-card wallet-returns bm-anim-up"
          style={stagger(3)}
          aria-labelledby="wallet-returns-title"
        >
          <div className="bony-card__head">
            <h2 id="wallet-returns-title">Ostatnie zwroty</h2>
          </div>
          {recent.length ? (
            <ul className="wallet-returns__list">
              {recent.map((v) => (
                <li key={v.id}>
                  <Link to={`/bony/${v.id}`} className="wallet-return">
                    <span
                      className="wallet-return__letter"
                      aria-hidden="true"
                      style={chainTileStyle(v.chain)}
                    >
                      {chainLetter(v.chain)}
                    </span>
                    <span className="wallet-return__body">
                      <strong>{v.chain}</strong>
                      <span>
                        {shortDate(v.createdAt)} · {returnState(v)}
                      </span>
                    </span>
                    <span className="wallet-return__amount">+{formatAmount(v.amount)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="bony-empty">Tu pojawią się bony z Twoich zwrotów.</p>
          )}
        </section>
      </div>
    </div>
  );
}
