import { createContext, useContext, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import butelkaPet from "./assets/butelka-pet.png";
import butelkomat from "./assets/butelkomat.png";
import animacja from "./assets/animacja.mp4";
import animacjaPoster from "./assets/animacja-poster.jpg";
import appPortfel from "./assets/app-portfel.jpg";
import appZglos from "./assets/app-zglos.jpg";
import ikonaZwrotka from "./assets/ikona-zwrotka.png";
import moneta1zl from "./assets/moneta-1zl.png";
import moneta50gr from "./assets/moneta-50gr.png";
import puszka from "./assets/puszka.png";
import tarcza from "./assets/tarcza.png";
import telefonMapa from "./assets/telefon-mapa.png";
import telefonSzczegoly from "./assets/telefon-szczegoly.png";
import wskaznik from "./assets/wskaznik.png";
import { FOOTER_DISCLAIMER } from "./disclaimer";
import {
  AppleLogo,
  FeatureIcon,
  GooglePlayLogo,
  KaucjaMark,
  QrPlaceholder,
  SOCIAL_ICONS,
  SocialIcon,
  type FeatureGlyph,
} from "./icons";
import "./landing.css";
import { useReveal } from "./reveal";

/*
 * Zwrotka home page, ported from the Figma file "Kaucja" (page Web,
 * "Strona główna · Zwrotka (styl Plata, pomarańcz)"). It has its own header and footer.
 * Rendered at the root of both apps/web (site) and apps/app (PWA), which pass in where the
 * download buttons and the developer portal live.
 */

export interface LandingProps {
  /** Target of every "Pobierz Zwrotkę" / store button: the PWA (a router path inside the app). */
  appHref: string;
  /** Developer portal ("Dla sklepów"); its links are hidden when it is not available. */
  developersHref?: string;
}

const Hrefs = createContext<LandingProps>({ appHref: "/" });

/** Placeholder href, replaced by `developersHref` (or dropped) when the page renders. */
const DEVELOPERS = "{developers}";

type Item = { label: string; href?: string };

function withDevelopers<T extends Item>(items: T[], developersHref?: string): T[] {
  return items.flatMap((item) =>
    item.href !== DEVELOPERS ? [item] : developersHref ? [{ ...item, href: developersHref }] : [],
  );
}

const NAV = [
  { label: "Mapa", href: "#korzysci" },
  { label: "Portfel", href: "#portfel" },
  { label: "Punkty", href: "#kroki" },
  { label: "Dla sklepów", href: DEVELOPERS },
  { label: "Bezpieczeństwo", href: "#bezpieczenstwo" },
  { label: "FAQ", href: "#przejrzystosc" },
];

const FEATURES: { glyph: FeatureGlyph; title: string; text: string }[] = [
  { glyph: "pin", title: "Wszystkie sieci", text: "Lidl, Biedronka, Kaufland, Dino i Żabka na jednej mapie" },
  { glyph: "bolt", title: "Status na żywo", text: "Działa, pełny czy awaria: zgłoszenia sprzed minut" },
  { glyph: "wallet", title: "Portfel bonów", text: "Bony z każdej sieci w jednym miejscu, z datą ważności" },
  { glyph: "star", title: "Punkty za pomoc", text: "Zgłoś status automatu i wymieniaj punkty na nagrody" },
];

const STEPS = [
  { title: "Znajdź działający automat", text: "Mapa pokazuje najbliższe automaty ze statusem i kolejką" },
  {
    title: "Oddaj butelki i puszki",
    text: "Nawigacja prowadzi pod sam automat, a status odświeża się po drodze",
  },
  {
    title: "Zeskanuj bon i zgarnij punkty",
    text: "Bon trafia do portfela, a za zgłoszenie statusu dostajesz punkty",
  },
];

const SHIELD = [
  {
    title: "Dane chronione 24/7",
    text: "Lokalizacja nie opuszcza telefonu bez twojej zgody, a konto chronimy szyfrowaniem",
  },
  {
    title: "Niezależni od sieci",
    text: "Nie należymy do żadnego sklepu, pokazujemy uczciwie także zepsute automaty",
  },
  {
    title: "Weryfikacja zgłoszeń",
    text: "Każdy status potwierdzają inni użytkownicy, więc fałszywe zgłoszenia szybko znikają",
  },
];

const LINKS = [
  { title: "Regulamin", text: "Zasady korzystania z aplikacji" },
  { title: "Jak liczymy status", text: "Skąd są zgłoszenia i jak je weryfikujemy" },
  { title: "Punkty i nagrody", text: "Ile punktów za zgłoszenie i jak je wymienić" },
  { title: "FAQ", text: "Najczęstsze pytania o kaucję i automaty" },
];

const FOOTER_COLUMNS: { title: string; items: { label: string; href?: string }[] }[] = [
  {
    title: "Produkt",
    items: [
      { label: "Mapa", href: "#korzysci" },
      { label: "Portfel", href: "#portfel" },
      { label: "Punkty", href: "#kroki" },
      { label: "Widżet", href: "#widzet" },
      { label: "Dla sklepów", href: DEVELOPERS },
    ],
  },
  {
    title: "Pomoc",
    items: [
      { label: "FAQ", href: "#przejrzystosc" },
      { label: "Bezpieczeństwo", href: "#bezpieczenstwo" },
      { label: "Jak liczymy status", href: "#przejrzystosc" },
      { label: "Kontakt", href: "mailto:hej@zwrotka.app" },
    ],
  },
  {
    title: "Zwrotka",
    items: [{ label: "O nas" }, { label: "Praca" }, { label: "Prasa" }, { label: "Partnerzy" }],
  },
];

/** Stagger index for reveal animations (`--zw-i`, 70 ms apart). */
const stagger = (i: number) => ({ "--zw-i": i }) as CSSProperties;

/** In-page anchors and other origins are plain links; router paths go through the SPA router. */
function NavLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  if (href.startsWith("/") && !href.startsWith("//")) {
    return (
      <Link to={href} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}

function Logo({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link
      to="/"
      className={`zw-logo${inverse ? " zw-logo--inverse" : ""}`}
      aria-label="Zwrotka, strona główna"
    >
      <img src={ikonaZwrotka} alt="" width="42" height="42" />
      <span>zwrotka</span>
    </Link>
  );
}

function DownloadButton({ variant }: { variant: "light" | "primary" | "outline" }) {
  const { appHref } = useContext(Hrefs);
  return (
    <NavLink className={`zw-btn zw-btn--${variant}`} href={appHref}>
      Pobierz Zwrotkę
    </NavLink>
  );
}

function StoreBadges({ size = "md" }: { size?: "md" | "sm" }) {
  const { appHref } = useContext(Hrefs);
  return (
    <div className={`zw-stores zw-stores--${size}`}>
      <NavLink className="zw-store" href={appHref}>
        <AppleLogo />
        <span>
          <small>Pobierz z</small>App Store
        </span>
      </NavLink>
      <NavLink className="zw-store" href={appHref}>
        <GooglePlayLogo />
        <span>
          <small>Pobierz z</small>Google Play
        </span>
      </NavLink>
    </div>
  );
}

/** A phone frame around a real screenshot of the Zwrotka app (390×844, demo mode). */
function Phone({
  src,
  alt,
  className,
  eager,
}: {
  src: string;
  alt: string;
  className?: string;
  eager?: boolean;
}) {
  return (
    <div className={`zw-phone ${className ?? ""}`}>
      <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} width="390" height="844" />
      <span className="zw-phone-camera" aria-hidden="true" />
    </div>
  );
}

/**
 * Product walkthrough video (Figma "Animacja · Zwrotka · aplikacja"): muted autoplay loop that
 * only plays while visible; with reduced motion it stays on the poster with controls.
 */
function DemoVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const reduced =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    const v = ref.current;
    if (!v || reduced || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) void v.play().catch(() => {});
        else v.pause();
      },
      { threshold: 0.25 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, [reduced]);
  return (
    <video
      ref={ref}
      className="zw-demo-video"
      src={animacja}
      poster={animacjaPoster}
      muted
      loop
      playsInline
      preload="metadata"
      controls={reduced}
      aria-label="Animacja: znajdź działający automat, sprawdź status, zrób zdjęcie bonu i zapisz go w bibliotece"
    />
  );
}

export function Landing(props: LandingProps) {
  return (
    <Hrefs.Provider value={props}>
      <LandingPage />
    </Hrefs.Provider>
  );
}

function LandingPage() {
  const { developersHref } = useContext(Hrefs);
  const nav = withDevelopers(NAV, developersHref);
  const footerColumns = FOOTER_COLUMNS.map((col) => ({
    ...col,
    items: withDevelopers(col.items, developersHref),
  }));
  const pageRef = useReveal<HTMLDivElement>();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView?.({ behavior: "smooth" });
  }, [hash]);

  return (
    <div className="zw-page" ref={pageRef}>
      <header className="zw-hero">
        <nav className="zw-nav zw-wrap" aria-label="Główna">
          <Logo inverse />
          <ul className="zw-nav-links">
            {nav.map((item) => (
              <li key={item.label}>
                <NavLink href={item.href}>{item.label}</NavLink>
              </li>
            ))}
          </ul>
          <DownloadButton variant="outline" />
        </nav>

        <div className="zw-hero-body zw-wrap">
          <div className="zw-hero-copy">
            <h1>Wszystkie automaty kaucyjne na jednej mapie</h1>
            <p>
              Sprawdź, który automat działa, zanim wyjdziesz z workiem. Lidl, Biedronka, Kaufland, Dino i
              Żabka w jednej aplikacji.
            </p>
            <DownloadButton variant="light" />
          </div>
          <img
            className="zw-hero-phone"
            src={telefonMapa}
            alt="Ekran mapy Zwrotki z automatami w pobliżu i ich statusem"
            width="610"
            height="880"
          />
        </div>
        <p className="zw-hero-note zw-wrap">
          Zwrotka jest niezależna i nie należy do żadnej sieci handlowej.
        </p>
      </header>

      <main>
        <section className="zw-demo zw-wrap" aria-labelledby="demo-heading">
          <h2 id="demo-heading" className="zw-sr">
            Zobacz, jak działa Zwrotka
          </h2>
          <div className="zw-demo-frame" data-reveal>
            <DemoVideo />
          </div>
        </section>

        <section id="korzysci" className="zw-features zw-wrap" aria-label="Korzyści">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="zw-feature" data-reveal style={stagger(i)}>
              <FeatureIcon glyph={f.glyph} />
              <h2>{f.title}</h2>
              <p>{f.text}</p>
            </div>
          ))}
        </section>

        <section className="zw-deposit" aria-labelledby="kaucja-heading">
          <div className="zw-deposit-art" aria-hidden="true">
            <img className="zw-coin zw-coin--a" src={moneta50gr} alt="" loading="lazy" />
            <img className="zw-coin zw-coin--b" src={moneta1zl} alt="" loading="lazy" />
            <img className="zw-coin zw-coin--c" src={moneta50gr} alt="" loading="lazy" />
            <div className="zw-can">
              <img src={puszka} alt="" loading="lazy" />
              <KaucjaMark className="zw-can-mark" />
            </div>
            <div className="zw-bottle">
              <img src={butelkaPet} alt="" loading="lazy" />
              <KaucjaMark className="zw-bottle-mark" />
            </div>
          </div>
          <div className="zw-deposit-copy" data-reveal>
            <p className="zw-deposit-amount">50 gr</p>
            <h2 id="kaucja-heading">
              za każdą butelkę <span>i puszkę</span>
            </h2>
            <p>
              Tyle wynosi kaucja za butelkę PET do 3 l i puszkę. Szkło wielokrotne 1 zł.
              <br />
              Zwrotka pilnuje, żeby żadna nie przepadła.
            </p>
            <DownloadButton variant="primary" />
          </div>
        </section>

        <section id="kroki" className="zw-steps zw-wrap" aria-labelledby="kroki-heading">
          <img
            className="zw-steps-art"
            data-reveal
            src={butelkomat}
            alt="Automat kaucyjny z otworem na butelki i ekranem dotykowym"
            loading="lazy"
          />
          <div>
            <h2 id="kroki-heading" className="zw-h2" data-reveal>
              Oddaj w trzech krokach
            </h2>
            <p className="zw-lead">Od drzwi do bonu bez zgadywania, który automat działa</p>
            <ol className="zw-step-list">
              {STEPS.map((s, i) => (
                <li key={s.title} data-reveal style={stagger(i + 1)}>
                  <span className="zw-step-no">{i + 1}</span>
                  <div>
                    <h3>{s.title}</h3>
                    <p>{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="portfel" className="zw-wallet zw-wrap" aria-labelledby="portfel-heading">
          <div className="zw-vouchers" aria-hidden="true" data-reveal>
            <div className="zw-voucher zw-voucher--orange">
              <span>Bon kaucyjny</span>
              <small>Lidl · Puławska</small>
              <strong>12,50 zł</strong>
              <i className="zw-voucher-chip" />
            </div>
            <div className="zw-voucher zw-voucher--silver">
              <span>Bon kaucyjny</span>
              <small>Biedronka · Zielona</small>
              <strong>4,00 zł</strong>
              <i className="zw-voucher-chip" />
            </div>
          </div>
          <h2 id="portfel-heading" className="zw-h2 zw-center" data-reveal>
            Wspólny portfel
            <br />
            dla całego domu
          </h2>
          <p className="zw-lead zw-center">Domownicy oddają butelki, a bony lądują w jednym portfelu</p>
          <div className="zw-bento">
            <article className="zw-card zw-card--gauge" data-reveal>
              <img src={wskaznik} alt="" loading="lazy" />
              <h3>
                Pełna kontrola
                <br />
                nad bonami
              </h3>
              <p>
                Przypomnienia o ważności, oznaczanie wykorzystanych i suma odzyskanej kaucji w tym miesiącu
              </p>
            </article>
            <article className="zw-card zw-card--phone" data-reveal style={stagger(1)}>
              <h3>Prosto dla każdego domownika</h3>
              <p>
                Dzieci i dziadkowie widzą tylko mapę i swoje bony.
                <br />
                Bez zakładania konta w pięciu sklepach.
              </p>
              <Phone
                src={appPortfel}
                alt="Ekran portfela kaucji w Zwrotce: odzyskana kaucja i bony do wykorzystania"
              />
            </article>
          </div>
        </section>

        <section className="zw-app zw-wrap" aria-labelledby="app-heading">
          <div className="zw-app-copy" data-reveal>
            <h2 id="app-heading" className="zw-h2" data-reveal>
              Po prostu
              <br />
              świetna aplikacja
            </h2>
            <p className="zw-lead">
              Najwygodniejszy sposób na oddawanie butelek. Mapa, status i bony w jednym miejscu, jak nigdy
              wcześniej.
            </p>
            <ul className="zw-chips" aria-label="Najważniejsze widoki">
              <li className="is-active">Mapa</li>
              <li>Portfel</li>
              <li>Zgłoszenia</li>
            </ul>
            <div className="zw-download">
              <span className="zw-qr">
                <QrPlaceholder />
              </span>
              <StoreBadges />
            </div>
          </div>
          <div className="zw-app-art" data-reveal style={stagger(1)}>
            <img
              src={telefonSzczegoly}
              alt="Ekran szczegółów automatu: status, kolejka i najbliższy działający automat"
              loading="lazy"
            />
          </div>
        </section>

        <section id="bezpieczenstwo" className="zw-shield" aria-labelledby="tarcza-heading">
          <div className="zw-shield-inner zw-wrap" data-reveal>
            <div>
              <h2 id="tarcza-heading">
                Tarcza
                <br />
                Zwrotki
              </h2>
              <dl>
                {SHIELD.map((s) => (
                  <div key={s.title}>
                    <dt>{s.title}</dt>
                    <dd>{s.text}</dd>
                  </div>
                ))}
              </dl>
              <a className="zw-btn zw-btn--ghost" href="#przejrzystosc">
                Czytaj więcej
              </a>
            </div>
            <img src={tarcza} alt="" loading="lazy" />
          </div>
        </section>

        <section id="widzet" className="zw-wrap" aria-labelledby="widzet-heading">
          <div className="zw-widget" data-reveal>
            <div className="zw-widget-copy">
              <h2 id="widzet-heading">
                Szybciej
                <br />z widżetem
              </h2>
              <p>
                Najbliższy działający automat prosto na ekranie głównym telefonu, bez otwierania aplikacji
              </p>
              <a className="zw-btn zw-btn--subtle" href="#przejrzystosc">
                Czytaj więcej
              </a>
            </div>
            <Phone src={appZglos} alt="Ekran zgłaszania statusu automatu w Zwrotce" />
          </div>
        </section>

        <section id="przejrzystosc" className="zw-faq zw-wrap" aria-labelledby="faq-heading">
          <h2 id="faq-heading" className="zw-h2 zw-center" data-reveal>
            Przejrzystość
            <br />
            na każdym kroku
          </h2>
          <p className="zw-lead zw-center">Dowiedz się więcej o Zwrotce</p>
          <ul className="zw-links">
            {LINKS.map((l, i) => (
              <li key={l.title} data-reveal style={stagger(i)}>
                <span>
                  <strong>{l.title}</strong>
                  {l.text}
                </span>
                <span aria-hidden="true">›</span>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="zw-footer">
        <div className="zw-wrap">
          <div className="zw-footer-top">
            <div className="zw-footer-main">
              <Logo />
              <div className="zw-footer-cols">
                {footerColumns.map((col) => (
                  <nav key={col.title} aria-label={col.title}>
                    <h2>{col.title}</h2>
                    <ul>
                      {col.items.map((item) => (
                        <li key={item.label}>
                          {item.href ? (
                            <NavLink href={item.href}>{item.label}</NavLink>
                          ) : (
                            <span>{item.label}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </nav>
                ))}
              </div>
            </div>
            <div className="zw-download">
              <span className="zw-qr">
                <QrPlaceholder />
              </span>
              <StoreBadges size="sm" />
            </div>
          </div>
          <div className="zw-footer-mid">
            <ul className="zw-socials" aria-label="Media społecznościowe">
              {Object.entries(SOCIAL_ICONS).map(([name, path]) => (
                <li key={name} title={name}>
                  <SocialIcon path={path} />
                  <span className="zw-sr">{name}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="zw-footer-bottom">
            <ul>
              <li>Regulamin</li>
              <li>Polityka prywatności</li>
              <li>Cookies</li>
              <li>Dostępność</li>
              {developersHref ? (
                <li>
                  <NavLink href={developersHref}>Dla deweloperów</NavLink>
                </li>
              ) : null}
            </ul>
            <span>Polski</span>
          </div>
          <p className="zw-disclaimer">{FOOTER_DISCLAIMER}</p>
          <p className="zw-copy">
            © {new Date().getFullYear()} Zwrotka. Zwrotka jest niezależną aplikacją i nie jest powiązana z
            operatorami systemu kaucyjnego ani sieciami handlowymi.
          </p>
        </div>
      </footer>
    </div>
  );
}
