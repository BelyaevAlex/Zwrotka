import { useEffect, useRef, useState, type CSSProperties } from "react";
import "./device.css";
import "./wallet-phone.css";

/*
 * Wallet mockup for the "Prosto dla każdego domownika" card: the app's "Portfel kaucji" screen
 * rebuilt in a phone. Once on screen the total counts up and the vouchers slide in; then every
 * few seconds a household member's new voucher drops in on top and the sums grow. Sized in em
 * (1em = 1/10 of a 390-wide screen's px). Static with reduced motion.
 */

type Voucher = { key: string; chain: string; amount: number; valid: string; soon?: boolean; from?: string };

const START: Voucher[] = [
  { key: "lidl", chain: "Lidl", amount: 12.5, valid: "ważny jeszcze 2 dni", soon: true },
  { key: "kaufland", chain: "Kaufland", amount: 4, valid: "ważny do 15.11" },
  { key: "biedronka", chain: "Biedronka", amount: 2.5, valid: "ważny do 30.11" },
];

const ARRIVALS: Omit<Voucher, "key">[] = [
  { chain: "Dino", amount: 6, valid: "ważny do 20.11", from: "Kuba" },
  { chain: "Żabka", amount: 1.5, valid: "ważny do 8.11", from: "Babcia Zosia" },
  { chain: "Lidl", amount: 3.5, valid: "ważny do 28.11", from: "Ola" },
];

const TOTAL = 186.5;
const FIRST_MS = 3200;
const CYCLE_MS = 4200;

const zl = (n: number) =>
  new Intl.NumberFormat("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Eases the shown number to `value` whenever it changes (starting from `from`). */
function useCountTo(value: number, from: number, ms = 900) {
  const [shown, setShown] = useState(from);
  const current = useRef(from);
  useEffect(() => {
    if (reducedMotion()) {
      current.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = current.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      current.current = a + (value - a) * (1 - (1 - t) ** 3);
      setShown(current.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return shown;
}

export function WalletPhone() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const [vouchers, setVouchers] = useState(START);
  const [arrived, setArrived] = useState(0);

  // Start when the card scrolls into view; the arrivals only run while it stays visible.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (reducedMotion() || typeof IntersectionObserver === "undefined") {
      setLive(true);
      return;
    }
    let visible = false;
    let timer: number | undefined;
    const schedule = (ms: number) => {
      timer = window.setTimeout(() => {
        if (visible && !document.hidden) {
          setArrived((n) => {
            const next = ARRIVALS[n % ARRIVALS.length]!;
            setVouchers((list) => [{ ...next, key: `new-${n}` }, ...list].slice(0, 4));
            return n + 1;
          });
        }
        schedule(CYCLE_MS);
      }, ms);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        visible = !!e?.isIntersecting;
        if (visible && timer === undefined) {
          setLive(true);
          schedule(FIRST_MS);
        }
      },
      { threshold: 0.3 },
    );
    io.observe(root);
    return () => {
      window.clearTimeout(timer);
      io.disconnect();
    };
  }, []);

  const added = vouchers.filter((v) => v.from).reduce((sum, v) => sum + v.amount, 0);
  const usable = vouchers.reduce((sum, v) => sum + v.amount, 0);
  const total = useCountTo(live ? TOTAL + added : 0, 0, live && arrived === 0 ? 1400 : 700);
  const shownUsable = useCountTo(usable, usable, 700);
  const latest = vouchers[0]?.from ? vouchers[0] : undefined;

  return (
    <div
      ref={rootRef}
      className={`zw-wp${live ? " is-live" : ""}`}
      role="img"
      aria-label="Ekran portfela kaucji w Zwrotce: odzyskana kaucja i bony do wykorzystania"
    >
      <div className="zw-wp-float" aria-hidden="true">
        <div className="zw-dev">
          <span className="zw-dev-btn zw-dev-btn--a" />
          <span className="zw-dev-btn zw-dev-btn--b" />
          <div className="zw-dev-screen">
            <div className="zw-dev-status">
              <span>9:41</span>
              <span className="zw-dev-batt" />
            </div>
            <span className="zw-dev-island" />

            <div className="zw-wp-body">
              <p className="zw-wp-title">Portfel kaucji</p>
              <p className="zw-wp-sub">Wszystko, co dom odzyskał z kaucji w 2026</p>
              <span className="zw-wp-scan">
                <svg viewBox="0 0 24 24">
                  <path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M7 12h10" />
                </svg>
              </span>
              <div className="zw-wp-hero">
                <small>Odzyskane w 2026</small>
                <strong key={arrived} className={arrived ? "is-bump" : undefined}>
                  {zl(total)}
                  <span> zł</span>
                </strong>
                <div className="zw-wp-stats">
                  <span style={{ "--wp-i": 0 } as CSSProperties}>
                    <b>{373 + arrived * 12}</b>opakowania
                  </span>
                  <span style={{ "--wp-i": 1 } as CSSProperties}>
                    <b>41 kg</b>mniej śmieci
                  </span>
                  <span style={{ "--wp-i": 2 } as CSSProperties}>
                    <b>1 240</b>pkt
                  </span>
                </div>
              </div>

              <div className="zw-wp-section">
                <strong>Bony do wykorzystania</strong>
                <span>{zl(shownUsable)} zł</span>
              </div>
              <ul className="zw-wp-list">
                {vouchers.map((v, i) => (
                  <li
                    key={v.key}
                    className={`zw-wp-voucher${v.from ? " is-new" : ""}`}
                    style={{ "--wp-i": i } as CSSProperties}
                  >
                    <span className="zw-wp-voucher-inner">
                      <span className="zw-wp-ticket">
                        <Barcode />
                      </span>
                      <span className="zw-wp-voucher-text">
                        <small>
                          {v.chain}
                          {v.from && <em> · od: {v.from}</em>}
                        </small>
                        <strong>{zl(v.amount)} zł</strong>
                        <small className={v.soon ? "is-soon" : undefined}>{v.valid}</small>
                      </span>
                      <span className="zw-wp-show">Pokaż kod</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <nav className="zw-wp-tabs">
              <span>Mapa</span>
              <span className="is-on">Portfel</span>
              <span>Bony</span>
              <span>Konto</span>
            </nav>

            {latest && (
              <span key={latest.key} className="zw-wp-toast">
                Nowy bon od: {latest.from} · +{zl(latest.amount)} zł
              </span>
            )}
            <span className="zw-dev-glare" />
          </div>
        </div>
      </div>
    </div>
  );
}

function Barcode() {
  return (
    <svg className="zw-wp-barcode" viewBox="0 0 40 20" preserveAspectRatio="none">
      {[0, 3, 5, 9, 11, 14, 18, 20, 23, 27, 29, 32, 36, 38].map((x, i) => (
        <rect key={x} x={x} width={i % 3 === 0 ? 2 : 1} height="20" />
      ))}
    </svg>
  );
}
