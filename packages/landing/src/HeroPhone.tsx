import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import butelkaPet from "./assets/butelka-pet.png";
import ikonaZwrotka from "./assets/ikona-zwrotka.png";
import moneta50gr from "./assets/moneta-50gr.png";
import "./hero-phone.css";

/*
 * Animated hero phone: the "01 Mapa" screen from the Figma hero (Kaucja, page Web, frame Hero)
 * rebuilt in HTML so it can move like a product ad. On load the phone swings in and the screen
 * assembles (pins drop, sheet slides up, route draws); then it cycles through nearby machines:
 * the map pans, the route redraws, the callout, highlighted row and notification follow.
 * Everything is sized in em (1em = 1/52 of the container width), so the phone scales with it.
 * Screen coordinates below are px of a 390x844 screen (divided by 10 into em).
 */

type Status = "ok" | "full";

const SPOTS: {
  chain: string;
  tile: { letter: string; bg: string; fg: string };
  street: string;
  meta: string;
  minutes: number;
  status: Status;
  pin: [number, number];
  route: string;
}[] = [
  {
    chain: "Lidl",
    tile: { letter: "L", bg: "#0050aa", fg: "#ffe500" },
    street: "Piotrkowska 120",
    meta: "350 m · 2 automaty · do 22:00",
    minutes: 4,
    status: "ok",
    pin: [250, 262],
    route: "M205 345 V306 H236 L250 284",
  },
  {
    chain: "Biedronka",
    tile: { letter: "B", bg: "#e30613", fg: "#fff" },
    street: "Zielona 8",
    meta: "450 m · uzupełnianie ~14:30",
    minutes: 6,
    status: "full",
    pin: [92, 238],
    route: "M205 345 V322 H118 L98 262",
  },
  {
    chain: "Kaufland",
    tile: { letter: "K", bg: "#e10915", fg: "#fff" },
    street: "Kilińskiego 55",
    meta: "700 m · 4 automaty · szkło",
    minutes: 9,
    status: "ok",
    pin: [62, 330],
    route: "M205 345 V368 H86 L72 350",
  },
];

/** Other machines on the map (not in the list): [x, y, colour]. */
const EXTRA_PINS: [number, number, string][] = [
  [304, 186, "ok"],
  [338, 318, "broken"],
  [286, 404, "off"],
];

const STATUS_LABEL: Record<Status, string> = { ok: "Działa", full: "Pełny" };
const CYCLE_MS = 4200;
const FIRST_CYCLE_MS = 5600;

const em = (px: number) => `${px / 10}em`;
const at = (x: number, y: number, i = 0) => ({ left: em(x), top: em(y), "--hp-i": i }) as CSSProperties;

export function HeroPhone({ label }: { label: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const maskId = useId();

  // Cycle through the spots while the hero is on screen (never with reduced motion).
  useEffect(() => {
    const root = rootRef.current;
    if (!root || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let visible = true;
    let timer: number | undefined;
    const schedule = (ms: number) => {
      timer = window.setTimeout(() => {
        if (visible && !document.hidden) setActive((i) => (i + 1) % SPOTS.length);
        schedule(CYCLE_MS);
      }, ms);
    };
    schedule(FIRST_CYCLE_MS);
    const io =
      typeof IntersectionObserver === "undefined"
        ? undefined
        : new IntersectionObserver(([e]) => (visible = e?.isIntersecting ?? true));
    io?.observe(root);
    return () => {
      window.clearTimeout(timer);
      io?.disconnect();
    };
  }, []);

  // Pointer parallax: the whole phone leans a little towards the cursor.
  useEffect(() => {
    const root = rootRef.current;
    if (
      !root ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      !window.matchMedia?.("(pointer: fine)").matches
    )
      return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        root.style.setProperty("--hp-px", ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
        root.style.setProperty("--hp-py", ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
      });
    };
    window.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  const spot = SPOTS[active]!;
  const [px, py] = spot.pin;
  const pan = { transform: `translate(${em((195 - px) * 0.22)}, ${em((290 - py) * 0.18)})` };
  const calloutLeft = Math.min(Math.max(px - 98, 12), 390 - 12 - 196);

  return (
    <div className="zw-hp" ref={rootRef} role="img" aria-label={label}>
      <div className="zw-hp-stage" aria-hidden="true">
        <div className="zw-hp-tilt">
          <div className="zw-hp-enter">
            <div className="zw-hp-float">
              <div className="zw-hp-device">
                <span className="zw-hp-btn zw-hp-btn--action" />
                <span className="zw-hp-btn zw-hp-btn--up" />
                <span className="zw-hp-btn zw-hp-btn--down" />
                <div className="zw-hp-screen">
                  {/* map + everything that pans with it */}
                  <div className="zw-hp-pan" style={pan}>
                    <MapArt />
                    <svg className="zw-hp-route" viewBox="0 0 390 844">
                      <defs>
                        <mask id={maskId} maskUnits="userSpaceOnUse">
                          <path key={active} className="zw-hp-route-draw" d={spot.route} pathLength={1} />
                        </mask>
                      </defs>
                      <path d={spot.route} mask={`url(#${maskId})`} />
                    </svg>
                    <span className="zw-hp-me" style={at(205, 345)} />
                    {SPOTS.map((s, i) => (
                      <Pin
                        key={s.chain}
                        x={s.pin[0]}
                        y={s.pin[1]}
                        tone={s.status}
                        i={i}
                        selected={i === active}
                      />
                    ))}
                    {EXTRA_PINS.map(([x, y, tone], i) => (
                      <Pin key={`${x}-${y}`} x={x} y={y} tone={tone} i={i + SPOTS.length} />
                    ))}
                    <div
                      key={active}
                      className="zw-hp-callout"
                      style={{ left: em(calloutLeft), top: em(py - 66) }}
                    >
                      <span className="zw-hp-tile zw-hp-tile--sm" style={tileStyle(spot.tile)}>
                        {spot.tile.letter}
                      </span>
                      <span>
                        {spot.chain} · {STATUS_LABEL[spot.status]}
                      </span>
                      <span className="zw-hp-eta">⚡ {spot.minutes} min</span>
                    </div>
                  </div>

                  <div className="zw-hp-status">
                    <span>9:41</span>
                    <StatusIcons />
                  </div>
                  <span className="zw-hp-island" />

                  <div className="zw-hp-search">
                    <SearchIcon />
                    <span>Gdzie oddać butelki?</span>
                    <span className="zw-hp-avatar">FW</span>
                  </div>
                  <span className="zw-hp-round zw-hp-round--filter">
                    <FilterIcon />
                  </span>
                  <div className="zw-hp-chips">
                    <span className="is-on">Wszystkie sieci (9)</span>
                    <span>Działa teraz</span>
                    <span>Puszki</span>
                    <span>Szkło</span>
                  </div>
                  <span className="zw-hp-round zw-hp-round--locate">
                    <LocateIcon />
                  </span>
                  <div className="zw-hp-legend">
                    <span className="ok">działa</span>
                    <span className="full">pełny</span>
                    <span className="broken">awaria</span>
                  </div>

                  <div className="zw-hp-sheet">
                    <span className="zw-hp-handle" />
                    <div className="zw-hp-sheet-head">
                      <div>
                        <strong>W pobliżu</strong>
                        <small>14 automatów · 6 sieci · 9 działa</small>
                      </div>
                      <span className="zw-hp-sort">Najbliżej ⇅</span>
                    </div>
                    {SPOTS.map((s, i) => (
                      <div
                        key={s.chain}
                        className={`zw-hp-row${i === active ? " is-active" : ""}`}
                        style={{ "--hp-i": i } as CSSProperties}
                      >
                        <span className="zw-hp-tile" style={tileStyle(s.tile)}>
                          {s.tile.letter}
                        </span>
                        <span className="zw-hp-row-text">
                          <small>{s.chain}</small>
                          <strong>{s.street}</strong>
                          <small>{s.meta}</small>
                        </span>
                        <span className="zw-hp-row-side">
                          <strong>{s.minutes} min</strong>
                          <span className={`zw-hp-badge zw-hp-badge--${s.status}`}>
                            {STATUS_LABEL[s.status]}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>

                  <nav className="zw-hp-tabs">
                    <span className="is-on">
                      <TabIcon d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" />
                      Mapa
                    </span>
                    <span>
                      <TabIcon d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01" />
                      Lista
                    </span>
                    <span>
                      <TabIcon d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0" />
                      Profil
                    </span>
                  </nav>
                  <span className="zw-hp-glare" />
                </div>
              </div>
            </div>
          </div>

          {/* floating ad props around the phone */}
          <div key={active} className="zw-hp-note">
            <img src={ikonaZwrotka} alt="" />
            <span>
              <small>Zwrotka · teraz</small>
              <strong>
                {spot.chain} {spot.street}: {STATUS_LABEL[spot.status].toLowerCase()}
              </strong>
              <small>{spot.minutes} min pieszo od ciebie</small>
            </span>
          </div>
          <img className="zw-hp-prop zw-hp-prop--coin" src={moneta50gr} alt="" />
          <img className="zw-hp-prop zw-hp-prop--bottle" src={butelkaPet} alt="" />
        </div>
      </div>
    </div>
  );
}

const tileStyle = (t: { bg: string; fg: string }) => ({ background: t.bg, color: t.fg });

function Pin({
  x,
  y,
  tone,
  i,
  selected,
}: {
  x: number;
  y: number;
  tone: string;
  i: number;
  selected?: boolean;
}) {
  return (
    <span className={`zw-hp-pin zw-hp-pin--${tone}${selected ? " is-selected" : ""}`} style={at(x, y, i)}>
      <svg viewBox="0 0 24 24">
        <path d="M10 3h4v2.2c1.8.8 3 2.6 3 4.6V19a2 2 0 01-2 2H9a2 2 0 01-2-2V9.8c0-2 1.2-3.8 3-4.6z" />
      </svg>
    </span>
  );
}

/** Street map in the 390x844 screen space, with a margin so it can pan. */
function MapArt() {
  return (
    <svg className="zw-hp-map" viewBox="-80 -80 550 1004" preserveAspectRatio="none">
      <rect x="-80" y="-80" width="550" height="1004" fill="#eceee9" />
      <g fill="#d3e9cd">
        <rect x="200" y="80" width="150" height="120" rx="14" />
        <rect x="-40" y="420" width="170" height="130" rx="14" />
        <rect x="300" y="460" width="160" height="110" rx="14" />
        <circle cx="120" cy="140" r="40" />
      </g>
      <path
        d="M-80 600 C40 560 140 640 260 610 S420 560 470 590"
        stroke="#cfe0f2"
        strokeWidth="26"
        fill="none"
      />
      <g stroke="#fff" strokeLinecap="round" fill="none">
        <g strokeWidth="11">
          <path d="M-80 120 H470M-80 300 H470M-80 400 H470M-80 520 H470M-80 690 H470" />
          <path d="M40 -80 V924M175 -80 V924M325 -80 V924" />
        </g>
        <g strokeWidth="16">
          <path d="M-60 560 L360 -40" />
          <path d="M240 -80 V924" />
        </g>
        <g strokeWidth="6">
          <path d="M-80 210 H470M-80 460 H470M110 -80 V924M400 -80 V924M-80 40 L470 380" />
        </g>
      </g>
      <g fill="#9a9aa8" fontSize="11" fontWeight="600" fontFamily="inherit">
        <text transform="translate(52 420) rotate(-55)">Piotrkowska</text>
        <text transform="translate(282 290) rotate(32)">Kilińskiego</text>
      </g>
    </svg>
  );
}

const ICON = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" {...ICON}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </svg>
  );
}

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" {...ICON}>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  );
}

function LocateIcon() {
  return (
    <svg viewBox="0 0 24 24" {...ICON}>
      <circle cx="12" cy="12" r="5" />
      <path d="M12 2v5M12 17v5M2 12h5M17 12h5" />
    </svg>
  );
}

function TabIcon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" {...ICON}>
      <path d={d} />
    </svg>
  );
}

function StatusIcons() {
  return (
    <svg viewBox="0 0 66 14" fill="currentColor">
      <rect x="0" y="9" width="3" height="5" rx="1" />
      <rect x="5" y="6" width="3" height="8" rx="1" />
      <rect x="10" y="3" width="3" height="11" rx="1" />
      <rect x="15" y="0" width="3" height="14" rx="1" />
      <path d="M31 13l-2.5-3a4 4 0 015 0zM25.5 7a8.5 8.5 0 0111 0l-1.6 1.8a6 6 0 00-7.8 0z" />
      <rect
        x="42"
        y="1"
        width="21"
        height="12"
        rx="3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <rect x="44" y="3" width="15" height="8" rx="2" />
      <rect x="64" y="5" width="2" height="4" rx="1" />
    </svg>
  );
}
