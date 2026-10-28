import { Icon } from "@bottlemap/ui-app";
import type { ReactNode } from "react";
import "../screens/onboarding.css";

/**
 * Onboarding artwork drawn with HTML/CSS/SVG (Figma "Laptop · Onboarding · Powitanie" and
 * "· Zgody"). Everything is laid out in design units (`--u`) so one drawing scales to the
 * laptop panel, the phone steps and the dialog. Purely decorative: hidden from assistive tech.
 */

/** zw/Sygnet · Limonka – the lime variant of the app icon used on the indigo welcome. */
export function SygnetLime({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <path
        d="M68 0H28C12.536 0 0 12.536 0 28v40c0 15.464 12.536 28 28 28h40c15.464 0 28-12.536 28-28V28C96 12.536 83.464 0 68 0Z"
        fill="var(--bm-lime)"
      />
      <path d="M66.4 33.6a25.9 25.9 0 1 1-40.7 3.1" stroke="#3A36E8" strokeWidth="8" strokeLinecap="round" />
      <path
        d="M35.2 28.3 32.1 42.8 20.7 31.4l14.5-3.1Z"
        fill="#3A36E8"
        stroke="#3A36E8"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M43 16h10v8l5 7.5v31a5 5 0 0 1-5 5H43a5 5 0 0 1-5-5v-31l5-7.5v-8Z" fill="#0C0B31" />
      <path d="M52.5 40h-9a2 2 0 1 0 0 4h9a2 2 0 1 0 0-4Z" fill="var(--bm-lime)" />
    </svg>
  );
}

export function ArrowRight({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M4.2 10h11.6M10.8 5l5 5-5 5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const HERO_CHIPS = [
  { letter: "L", name: "Lidl", x: 27.5, y: 112.5, r: 0 },
  { letter: "B", name: "Biedronka", x: 297, y: 133, r: -4 },
  { letter: "K", name: "Kaufland", x: 12, y: 408, r: -4 },
  { letter: "D", name: "Dino", x: 336, y: 417, r: 4 },
  { letter: "Ż", name: "Żabka", x: 74, y: 529, r: 4 },
  { letter: "N", name: "Netto", x: 290, y: 528, r: -4 },
];

/** Big lime sygnet with the chain chips orbiting it (design box 487.5 × 600 units). */
export function WelcomeOrbit() {
  return (
    <div className="ob-orbit" aria-hidden="true">
      <span className="ob-orbit__ring ob-orbit__ring--1" />
      <span className="ob-orbit__ring ob-orbit__ring--2" />
      <span className="ob-orbit__ring ob-orbit__ring--3" />
      <SygnetLime className="ob-orbit__sygnet" />
      {HERO_CHIPS.map((c, i) => (
        <span
          key={c.name}
          className="ob-orbit__chip"
          style={{
            left: `calc(var(--u) * ${c.x})`,
            top: `calc(var(--u) * ${c.y})`,
            transform: `rotate(${c.r}deg)`,
            animationDelay: `${i * 60}ms, ${i * -0.9}s`,
          }}
        >
          <span className="ob-orbit__letter">{c.letter}</span>
          {c.name}
        </span>
      ))}
    </div>
  );
}

function MiniChip({ letter, name, x, y }: { letter: string; name: string; x: number; y: number }) {
  return (
    <span className="ob-mchip" style={{ left: `calc(var(--u) * ${x})`, top: `calc(var(--u) * ${y})` }}>
      <span className="ob-mchip__letter">{letter}</span>
      {name}
    </span>
  );
}

function Pin({ tone, x, y }: { tone: "ok" | "warn" | "danger"; x: number; y: number }) {
  return (
    <span
      className={`ob-mpin ob-mpin--${tone}`}
      style={{ left: `calc(var(--u) * ${x})`, top: `calc(var(--u) * ${y})` }}
    />
  );
}

/** Krok 1 · mini map with status pins and chain chips. */
export function MapArt() {
  return (
    <div className="ob-ill" aria-hidden="true">
      <div className="ob-ill__panel ob-ill__panel--map">
        <div className="ob-minimap">
          <i style={{ top: "calc(var(--u) * 18.75)" }} className="ob-minimap__h" />
          <i style={{ top: "calc(var(--u) * 52.5)" }} className="ob-minimap__h" />
          <i style={{ top: "calc(var(--u) * 78.75)" }} className="ob-minimap__h" />
          <i style={{ left: "calc(var(--u) * 22.5)" }} className="ob-minimap__v" />
          <i style={{ left: "calc(var(--u) * 75)" }} className="ob-minimap__v" />
          <i className="ob-minimap__road" />
          <i className="ob-minimap__park" />
          <Pin tone="ok" x={11.25} y={30} />
          <Pin tone="warn" x={82.5} y={7.5} />
          <Pin tone="ok" x={60} y={63.75} />
          <Pin tone="danger" x={30} y={71.25} />
          <Pin tone="ok" x={90} y={56.25} />
          <i className="ob-minimap__me" />
        </div>
        <MiniChip letter="L" name="Lidl" x={5.25} y={112.5} />
        <MiniChip letter="B" name="Biedronka" x={36} y={123.75} />
        <MiniChip letter="K" name="Kaufland" x={75} y={111} />
        <MiniChip letter="D" name="Dino" x={84.75} y={131.25} />
        <MiniChip letter="Ż" name="Żabka" x={7.5} y={131.25} />
      </div>
    </div>
  );
}

const STATUS_ROWS = [
  {
    tone: "ok",
    icon: "check",
    title: "Lidl · Piotrkowska",
    sub: "2 min temu",
    label: "Działa",
    y: 26.25,
    r: 0,
  },
  {
    tone: "warn",
    icon: "full",
    title: "Biedronka · Zielona",
    sub: "uzupełnienie ~14:30",
    label: "Pełny",
    y: 61,
    r: 2,
  },
  {
    tone: "danger",
    icon: "alert",
    title: "Dino · Wólczańska",
    sub: "zgłosiły 3 osoby",
    label: "Awaria",
    y: 95.25,
    r: 0,
  },
] as const;

/** Krok 2 · live status cards and the "+10 pkt" reward. */
export function StatusArt() {
  return (
    <div className="ob-ill" aria-hidden="true">
      <div className="ob-ill__panel ob-ill__panel--status">
        {STATUS_ROWS.map((s) => (
          <div
            key={s.title}
            className={`ob-mcard ob-mcard--${s.tone}`}
            style={{
              top: `calc(var(--u) * ${s.y})`,
              left: `calc(var(--u) * ${s.r ? 14.5 : 7.5})`,
              transform: s.r ? `rotate(${s.r}deg)` : undefined,
            }}
          >
            <span className="ob-mcard__icon">
              <Icon name={s.icon} size={8} strokeWidth={2.5} />
            </span>
            <span className="ob-mcard__text">
              <b>{s.title}</b>
              <small>{s.sub}</small>
            </span>
            <span className="ob-mcard__status">
              <i />
              {s.label}
            </span>
          </div>
        ))}
        <span className="ob-points">
          <Icon name="zap" size={6} strokeWidth={3} />
          +10 pkt za zgłoszenie
        </span>
      </div>
    </div>
  );
}

const WALLET_ROWS = [
  { letter: "K", chain: "Kaufland", amount: "4,00 zł", y: 58, r: 3 },
  { letter: "B", chain: "Biedronka", amount: "2,50 zł", y: 81, r: -2 },
  { letter: "L", chain: "Lidl", amount: "12,50 zł", y: 110.25, r: 0 },
];

/** Krok 3 · the deposit wallet: yearly total and vouchers from different chains. */
export function WalletArt() {
  return (
    <div className="ob-ill" aria-hidden="true">
      <div className="ob-ill__panel ob-ill__panel--wallet">
        <div className="ob-wallet__sum">
          <small>Odzyskane w 2026</small>
          <b>186,50 zł</b>
        </div>
        {WALLET_ROWS.map((w) => (
          <div
            key={w.chain}
            className="ob-mcard ob-mcard--voucher"
            style={{
              top: `calc(var(--u) * ${w.y})`,
              transform: w.r ? `rotate(${w.r}deg)` : undefined,
            }}
          >
            <span className="ob-mcard__icon ob-mcard__icon--letter">{w.letter}</span>
            <span className="ob-mcard__text">
              <small>{w.chain}</small>
              <b>{w.amount}</b>
            </span>
            <Icon name="qr" size={10} strokeWidth={2} className="ob-mcard__qr" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Consents · location pulse with a sample notification. */
export function ConsentsArt({ sygnet }: { sygnet: ReactNode }) {
  return (
    <div className="ob-cart" aria-hidden="true">
      <span className="ob-cart__ring ob-cart__ring--1" />
      <span className="ob-cart__ring ob-cart__ring--2" />
      <span className="ob-cart__ring ob-cart__ring--3" />
      <span className="ob-cart__pin">
        <Icon name="pin" size={36} strokeWidth={1.6} />
      </span>
      <div className="ob-cart__note">
        {sygnet}
        <span>
          <small>Zwrotka · teraz</small>
          <b>Automat w Lidlu znów przyjmuje butelki</b>
        </span>
      </div>
    </div>
  );
}

/** Step dots (zw/Kropki): `total` dots, the active one stretched. */
export function StepDots({ total, active, label }: { total: number; active: number; label?: string }) {
  return (
    <div className="ob-dots" role="img" aria-label={label ?? `Krok ${active + 1} z ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={i === active ? "ob-dots__dot ob-dots__dot--on" : "ob-dots__dot"} />
      ))}
    </div>
  );
}
