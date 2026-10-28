/**
 * First-run onboarding state (welcome on /witaj, then the two consents over the map).
 *
 * - `bm.onboarding.done`: "1" once the user finished or skipped onboarding. Never shown again.
 * - `bm.onboarding.stage`: "consents" after "Zaczynamy" – the gate then shows the consents step.
 * - `bm.onboarding.returnTo`: where the user was going when the gate sent them to /witaj.
 */

export const ONBOARDING_DONE_KEY = "bm.onboarding.done";
export const ONBOARDING_STAGE_KEY = "bm.onboarding.stage";
export const ONBOARDING_RETURN_KEY = "bm.onboarding.returnTo";

/** The only entry that starts onboarding (manifest start_url, landing CTA). Deep links never do. */
export const ONBOARDING_ENTRY = "/mapa";

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function set(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage unavailable (private mode): onboarding simply shows again next time
  }
}

export function isOnboardingDone(): boolean {
  return get(ONBOARDING_DONE_KEY) === "1";
}

export function isConsentsPending(): boolean {
  return !isOnboardingDone() && get(ONBOARDING_STAGE_KEY) === "consents";
}

/** Only same-app paths are accepted, so a stored value can never redirect off-site. */
function safePath(p: string | null): string | null {
  if (!p || !p.startsWith("/") || p.startsWith("//")) return null;
  if (p.startsWith("/witaj") || p.startsWith("/zaloguj")) return null;
  return p;
}

export function rememberReturnTo(path: string) {
  set(ONBOARDING_RETURN_KEY, safePath(path));
}

/** Where to continue after /witaj ("/mapa" unless the gate remembered something else). */
export function returnPath(): string {
  return safePath(get(ONBOARDING_RETURN_KEY)) ?? ONBOARDING_ENTRY;
}

/** "Zaczynamy" on the welcome: the consents come next, over the app. */
export function startConsents() {
  set(ONBOARDING_STAGE_KEY, "consents");
}

/** Finished or skipped: never show onboarding again. */
export function completeOnboarding() {
  set(ONBOARDING_DONE_KEY, "1");
  set(ONBOARDING_STAGE_KEY, null);
  set(ONBOARDING_RETURN_KEY, null);
}

/** Should the gate send a user who opened `pathname` to the welcome? */
export function shouldShowWelcome(pathname: string): boolean {
  return pathname === ONBOARDING_ENTRY && !isOnboardingDone() && !isConsentsPending();
}
