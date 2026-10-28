import { Icon, type IconName } from "@bottlemap/ui-app";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { config } from "../config";
import { useLocation } from "../location/LocationProvider";
import { enableBrowserPush } from "../pwa/enablePush";
import { currentPushEnv, pushAvailability, type PushAvailability } from "../pwa/push";
import { ArrowRight, ConsentsArt, StepDots } from "./OnboardingArt";
import { ZwrotkaLogo, ZwrotkaSygnet } from "./ZwrotkaLogo";

function safePushAvailability(): PushAvailability {
  try {
    return pushAvailability(currentPushEnv(config.vapidPublicKey));
  } catch {
    return "unsupported";
  }
}

interface ConsentRowProps {
  icon: IconName;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}

/** One consent: the whole row is the switch (same pattern as the settings SwitchRow). */
function ConsentRow({ icon, title, description, checked, disabled, onChange }: ConsentRowProps) {
  const descId = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={descId}
      disabled={disabled}
      className="ob-consent"
      onClick={() => onChange(!checked)}
    >
      <span className="ob-consent__icon">
        <Icon name={icon} size={20} />
      </span>
      <span className="ob-consent__text">
        <b>{title}</b>
        <span id={descId}>{description}</span>
      </span>
      <span className="ob-switch" aria-hidden="true" />
    </button>
  );
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface ConsentsDialogProps {
  /** "dialog": centred modal over the app (laptop); "screen": full-screen step (phones). */
  variant: "dialog" | "screen";
  /** Called once the user allowed, skipped or dismissed. */
  onDone: () => void;
}

/**
 * "Pozwól nam pomóc." – the last onboarding step (Figma "Laptop · Onboarding · Zgody").
 * The switches choose what "Zezwól i zaczynamy" asks the browser for: a location fix through
 * the LocationProvider and Web Push through the existing enablePush flow.
 */
export function ConsentsDialog({ variant, onDone }: ConsentsDialogProps) {
  const location = useLocation();
  const push = useMemo(safePushAvailability, []);
  // Web Push can't be enabled here (no VAPID key in dev/demo, unsupported browser): don't offer it.
  const pushBlocked = push === "unsupported" || push === "not-configured";
  const locationBlocked = location.permission === "unsupported" || location.permission === "denied";
  const [wantLocation, setWantLocation] = useState(!locationBlocked);
  const [wantPush, setWantPush] = useState(!pushBlocked);
  const titleId = useId();
  const textId = useId();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (locationBlocked) setWantLocation(false);
  }, [locationBlocked]);

  // Focus the dialog's first control; give focus back to where it was when it closes.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => previous?.focus?.();
  }, []);

  const allow = () => {
    // Both requests start inside the click, so browsers accept them as user-initiated.
    if (wantLocation && !locationBlocked) void location.request().catch(() => null);
    if (wantPush && !pushBlocked) void enableBrowserPush().catch(() => "unsupported");
    onDone();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onDone();
      return;
    }
    if (e.key !== "Tab" || !ref.current) return;
    const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (items.length === 0) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const locationDesc = locationBlocked
    ? location.permission === "denied"
      ? "Zablokowana w ustawieniach przeglądarki"
      : "Niedostępna na tym urządzeniu"
    : "Pokażemy najbliższe automaty";
  const pushDesc = pushBlocked ? "Niedostępne w tej przeglądarce" : "Gdy ulubiony automat się opróżni";

  return createPortal(
    <div className={variant === "dialog" ? "ob-modal bm-anim-fade" : "ob-modal ob-modal--screen"}>
      <div
        ref={ref}
        className={variant === "dialog" ? "ob-consents bm-anim-pop" : "ob-consents bm-anim-right"}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        onKeyDown={onKeyDown}
      >
        <div className="ob-top">
          <ZwrotkaLogo size={28} />
          <button type="button" className="ob-skip" onClick={onDone}>
            Pomiń
          </button>
        </div>
        <ConsentsArt sygnet={<ZwrotkaSygnet size={36} />} />
        <div className="ob-consents__text">
          <h2 id={titleId}>Pozwól nam pomóc.</h2>
          <p id={textId}>Potrzebujemy tylko dwóch zgód. Możesz je zmienić w każdej chwili w ustawieniach.</p>
        </div>
        <div className="ob-consents__list">
          <ConsentRow
            icon="pin"
            title="Lokalizacja"
            description={locationDesc}
            checked={wantLocation}
            disabled={locationBlocked}
            onChange={setWantLocation}
          />
          <ConsentRow
            icon="bell"
            title="Powiadomienia"
            description={pushDesc}
            checked={wantPush}
            disabled={pushBlocked}
            onChange={setWantPush}
          />
        </div>
        <div className="ob-consents__spacer" />
        <div className="ob-consents__nav">
          <StepDots total={4} active={3} />
          <button type="button" className="ob-cta ob-cta--primary" onClick={allow}>
            {wantLocation || wantPush ? "Zezwól i zaczynamy" : "Zaczynamy"} <ArrowRight />
          </button>
          <button type="button" className="ob-later" onClick={onDone}>
            Nie teraz
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
