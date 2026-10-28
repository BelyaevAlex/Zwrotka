import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  MapArt,
  StatusArt,
  StepDots,
  WalletArt,
  WelcomeOrbit,
} from "../components/OnboardingArt";
import { GoogleSignIn } from "../components/GoogleSignIn";
import { ZwrotkaLogo } from "../components/ZwrotkaLogo";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { completeOnboarding, returnPath, startConsents } from "../lib/onboarding";
import "./onboarding.css";

interface Step {
  title: string;
  text: string;
  art: ReactNode;
}

const STEPS: Step[] = [
  {
    title: "Wszystkie sieci. Jedna mapa.",
    text: "Lidl, Biedronka, Kaufland, Dino, Żabka i inne — najbliższy automat znajdziesz w kilka sekund.",
    art: <MapArt />,
  },
  {
    title: "Sprawdź, zanim wyjdziesz z workiem.",
    text: "Społeczność na bieżąco zgłasza, czy automat działa, jest pełny albo ma kolejkę. Za każde zgłoszenie dostajesz punkty.",
    art: <StatusArt />,
  },
  {
    title: "Bony z każdej sieci w jednym portfelu.",
    text: "Zeskanuj bon z automatu — policzymy, ile odzyskujesz, i przypomnimy, zanim straci ważność.",
    art: <WalletArt />,
  },
];

function BrandBlock() {
  return (
    <div className="ob-brand">
      <h1 className="ob-brand__word">zwrotka</h1>
      <p className="ob-brand__slogan">Oddaj. Odzyskaj. Powtórz.</p>
      <p className="ob-brand__tagline">
        Wszystkie automaty kaucyjne w Polsce <br />
        na jednej mapie — niezależnie od sklepu.
      </p>
    </div>
  );
}

/**
 * /witaj – first-run welcome (Figma "Laptop · Onboarding · Powitanie"; phones: stepped
 * Onboarding 1–4). "Zaczynamy" continues to the consents over the map, "Pomiń" ends onboarding.
 */
export default function OnboardingScreen() {
  const desktop = useIsDesktop();
  const navigate = useNavigate();

  const skip = useCallback(() => {
    const to = returnPath();
    completeOnboarding();
    navigate(to, { replace: true });
  }, [navigate]);

  const start = useCallback(() => {
    const to = returnPath();
    startConsents();
    navigate(to, { replace: true });
  }, [navigate]);

  return desktop ? (
    <DesktopWelcome onSkip={skip} onStart={start} />
  ) : (
    <PhoneWelcome onSkip={skip} onStart={start} />
  );
}

interface FlowProps {
  onSkip: () => void;
  onStart: () => void;
}

function SkipButton({ onClick, light }: { onClick: () => void; light?: boolean }) {
  return (
    <button type="button" className={light ? "ob-skip ob-skip--light" : "ob-skip"} onClick={onClick}>
      Pomiń
    </button>
  );
}

/**
 * Signing in is offered right at the welcome, under "Zaczynamy": it is what carries a user's bons
 * and favourites to their next device. Skipping it costs nothing — the app works anonymously, so
 * the block renders nothing at all when Google sign-in is not configured.
 */
function WelcomeSignIn() {
  return (
    <div className="ob-signin">
      <p className="ob-signin__lead">Masz już konto? Zaloguj się, żeby mieć bony na każdym urządzeniu.</p>
      <GoogleSignIn />
    </div>
  );
}

function DesktopWelcome({ onSkip, onStart }: FlowProps) {
  return (
    <div className="ob-split">
      <section className="ob-split__brand" aria-label="Zwrotka">
        <div className="ob-hero">
          <WelcomeOrbit />
          <BrandBlock />
        </div>
      </section>
      <main className="ob-split__how">
        <div className="ob-top">
          <ZwrotkaLogo size={28} />
          <SkipButton onClick={onSkip} />
        </div>
        <h2 className="ob-how__title">Jak to działa</h2>
        <ol className="ob-how__list">
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              className="ob-how__card bm-anim-up"
              style={{ "--bm-i": i * 2 + 2 } as CSSProperties}
            >
              <div className="ob-how__art">{s.art}</div>
              <div className="ob-how__text">
                <span className="ob-krok">Krok {i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="ob-how__spacer" />
        <button type="button" className="ob-cta ob-cta--lime" onClick={onStart}>
          Zaczynamy <ArrowRight />
        </button>
        <WelcomeSignIn />
      </main>
    </div>
  );
}

function PhoneWelcome({ onSkip, onStart }: FlowProps) {
  // 0 = welcome, 1..3 = the three "Jak to działa" steps. The consents (step 4) follow over the map.
  const [step, setStep] = useState(0);
  const [back, setBack] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const next = useCallback(() => {
    if (step >= STEPS.length) onStart();
    else {
      setBack(false);
      setStep(step + 1);
    }
  }, [step, onStart]);
  const prev = useCallback(() => {
    setBack(true);
    setStep((s) => Math.max(0, s - 1));
  }, []);
  const slide = back ? "ob-slide-back" : "bm-anim-right";

  // Moving between steps: announce the new step by focusing its heading.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev]);

  const onPointerDown = (e: PointerEvent) => {
    swipe.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(e.clientY - s.y)) return;
    if (dx < 0) next();
    else prev();
  };
  const swipeHandlers = { onPointerDown, onPointerUp, onPointerCancel: () => (swipe.current = null) };

  if (step === 0) {
    return (
      <main className="ob-phone ob-phone--brand" {...swipeHandlers}>
        <div className="ob-top ob-top--end">
          <SkipButton onClick={onSkip} light />
        </div>
        <div className="ob-phone__hero bm-anim-fade">
          <WelcomeOrbit />
        </div>
        <BrandBlock />
        <div className="ob-phone__actions">
          <button type="button" className="ob-cta ob-cta--lime" onClick={next}>
            Zaczynamy <ArrowRight />
          </button>
          <WelcomeSignIn />
        </div>
      </main>
    );
  }

  const s = STEPS[step - 1]!;
  return (
    <main className="ob-phone" {...swipeHandlers}>
      <div className="ob-top">
        <ZwrotkaLogo size={28} />
        <SkipButton onClick={onSkip} />
      </div>
      <div key={`art-${step}`} className={`ob-phone__art ${slide}`}>
        {s.art}
      </div>
      <div
        key={`text-${step}`}
        className={`ob-phone__text ${slide}`}
        style={{ "--bm-i": 2 } as CSSProperties}
      >
        <span className="ob-krok">Krok {step}</span>
        <h1 ref={headingRef} tabIndex={-1}>
          {s.title}
        </h1>
        <p>{s.text}</p>
      </div>
      <div className="ob-phone__actions">
        <StepDots total={STEPS.length + 1} active={step - 1} />
        <button type="button" className="ob-cta ob-cta--primary" onClick={next}>
          Dalej <ArrowRight />
        </button>
      </div>
    </main>
  );
}
