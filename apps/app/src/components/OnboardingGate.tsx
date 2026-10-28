import { useCallback, useEffect, useState } from "react";
import { useLocation as useRouterLocation, useNavigate } from "react-router-dom";
import { useIsDesktop } from "../hooks/useMediaQuery";
import {
  completeOnboarding,
  isConsentsPending,
  rememberReturnTo,
  shouldShowWelcome,
} from "../lib/onboarding";
import { ConsentsDialog } from "./ConsentsDialog";

// The welcome is decided once per page load, on the first in-app screen: a session that starts
// on a deep link (push notification, shared store link) is never redirected later on.
let decided = false;

/** Test hook: forget the per-page-load decision. */
export function resetOnboardingGate() {
  decided = false;
}

/**
 * First-run onboarding. A first visit that opens the map goes to /witaj (remembering the exact
 * URL); after "Zaczynamy" the consents show over the app – a dialog on laptops, a full screen on
 * phones. "Pomiń" / "Nie teraz" / allowing end it for good (bm.onboarding.done).
 */
export function OnboardingGate() {
  const { pathname, search, hash } = useRouterLocation();
  const navigate = useNavigate();
  const desktop = useIsDesktop();
  const [consents, setConsents] = useState(isConsentsPending);

  useEffect(() => {
    if (decided) return;
    decided = true;
    if (shouldShowWelcome(pathname)) {
      rememberReturnTo(`${pathname}${search}${hash}`);
      navigate("/witaj", { replace: true });
    }
    // Only the first screen of the page load counts (see `decided`), hence no dependencies.
  }, []);

  const done = useCallback(() => {
    completeOnboarding();
    setConsents(false);
  }, []);

  if (!consents) return null;
  return <ConsentsDialog variant={desktop ? "dialog" : "screen"} onDone={done} />;
}
