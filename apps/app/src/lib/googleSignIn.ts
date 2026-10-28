/**
 * Sign-in with Google through Google Identity Services.
 *
 * GIS is used rather than a redirect flow because the whole exchange stays on one page: Google
 * hands back an ID token in the browser, the API verifies it and issues the normal session. No
 * callback route, no `state` to park somewhere, nothing to clean up if the user walks away.
 *
 * The script is fetched from Google on first use, so sign-in needs a network connection even
 * though the rest of the PWA does not.
 */

const SCRIPT_URL = "https://accounts.google.com/gsi/client";
const SCRIPT_ID = "google-identity-services";

interface CredentialResponse {
  credential?: string;
}

export type GoogleButtonTheme = "outline" | "filled_blue" | "filled_black";

export interface GoogleButtonOptions {
  theme?: GoogleButtonTheme;
  /** Pixel width of the button; omit to fill the parent (capped at 400). */
  width?: number;
  text?: "signin_with" | "continue_with";
}

interface GoogleAccountsId {
  initialize(config: {
    client_id: string;
    callback: (response: CredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    use_fedcm_for_prompt?: boolean;
  }): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
  prompt(): void;
  disableAutoSelect(): void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleAccountsId } };
  }
}

export class GoogleSignInError extends Error {}

let loading: Promise<GoogleAccountsId> | undefined;

/** Loads the GIS script once; repeated calls share the first attempt. */
export function loadGoogleIdentity(): Promise<GoogleAccountsId> {
  loading ??= new Promise<GoogleAccountsId>((resolve, reject) => {
    const ready = () => {
      const id = window.google?.accounts?.id;
      if (id) resolve(id);
      else reject(new GoogleSignInError("Google Identity Services loaded without accounts.id"));
    };
    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (window.google?.accounts?.id) return ready();
    if (existing) {
      existing.addEventListener("load", ready, { once: true });
      existing.addEventListener("error", () => reject(new GoogleSignInError("Could not load Google")), {
        once: true,
      });
      return;
    }
    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.addEventListener("load", ready, { once: true });
    script.addEventListener("error", () => reject(new GoogleSignInError("Could not load Google")), {
      once: true,
    });
    document.head.append(script);
  }).catch((err) => {
    // A failed load must not be cached, or a user who was briefly offline could never sign in.
    loading = undefined;
    throw err;
  });
  return loading;
}

/**
 * Renders Google's own button into `parent` and resolves with the ID token once the user picks
 * an account. Google insists on rendering the button itself (its branding rules), so there is
 * no way to drive this from an arbitrary element of ours.
 */
export async function renderGoogleButton(
  parent: HTMLElement,
  clientId: string,
  onCredential: (idToken: string) => void,
  onError: (err: unknown) => void,
  options: GoogleButtonOptions = {},
): Promise<void> {
  const id = await loadGoogleIdentity();
  id.initialize({
    client_id: clientId,
    callback: (response) => {
      if (response.credential) onCredential(response.credential);
      else onError(new GoogleSignInError("Google returned no credential"));
    },
    // Signing in is always a deliberate act here; nothing should happen just by opening the page.
    auto_select: false,
    cancel_on_tap_outside: true,
  });
  parent.replaceChildren();
  const width =
    options.width ??
    Math.max(240, Math.min(400, Math.floor(parent.getBoundingClientRect().width) || 320));
  id.renderButton(parent, {
    type: "standard",
    theme: options.theme ?? "outline",
    size: "large",
    text: options.text ?? "continue_with",
    // "pill" is ignored for the personalized "Sign in as…" button; CSS clips the iframe instead.
    shape: "rectangular",
    width,
    logo_alignment: "left",
  });
}

/** Stops Google from silently re-selecting the account on the next visit after a sign-out. */
export async function forgetGoogleAccount(): Promise<void> {
  const id = window.google?.accounts?.id;
  id?.disableAutoSelect();
}
