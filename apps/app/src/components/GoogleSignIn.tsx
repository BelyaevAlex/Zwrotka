import { Button } from "@bottlemap/ui-app";
import { useEffect, useRef, useState } from "react";
import { useMe, useSignInWithGoogle, useSignOut } from "../api/queries";
import { config } from "../config";
import {
  renderGoogleButton,
  type GoogleButtonOptions,
  type GoogleButtonTheme,
} from "../lib/googleSignIn";
import "./google-signin.css";

export interface GoogleSignInProps {
  /** Visual context: brand plate on /zaloguj, plain card on /account. */
  appearance?: "brand" | "default";
  /** When signed in, offer "Wyloguj się" (Konto). */
  showSignOut?: boolean;
}

/**
 * Sign-in with Google, or who is signed in once it has happened.
 *
 * Renders nothing when VITE_GOOGLE_CLIENT_ID is unset, which mirrors the server: without a
 * client id the API leaves /v1/auth/google unregistered, so offering the button would only
 * produce a 404.
 */
export function GoogleSignIn({ appearance = "default", showSignOut = false }: GoogleSignInProps) {
  const me = useMe();
  const signIn = useSignInWithGoogle();
  const signOut = useSignOut();
  const slot = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const clientId = config.googleClientId;
  const signedIn = me.data?.googleLinked === true;

  // Held in a ref so the effect below does not depend on the mutation object: it changes
  // identity on every state transition, and re-rendering Google's button makes it flicker.
  const submit = useRef(signIn.mutate);
  submit.current = signIn.mutate;

  useEffect(() => {
    if (!clientId || signedIn || !slot.current) return;
    let cancelled = false;
    const el = slot.current;
    const opts: GoogleButtonOptions = {
      // Outline on the white plate (brand) / account card; filled_blue fights the indigo hero.
      theme: "outline" satisfies GoogleButtonTheme,
      // "continue_with" localises to a very long Polish string that overflows the pill.
      text: "signin_with",
    };
    void renderGoogleButton(
      el,
      clientId,
      (idToken) => {
        if (!cancelled) submit.current(idToken);
      },
      (err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
      },
      opts,
    ).catch((err: unknown) => {
      if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      cancelled = true;
    };
    // Only re-run when signing in becomes possible or unnecessary.
  }, [clientId, signedIn, appearance]);

  if (!clientId) return null;

  if (signedIn) {
    return (
      <div className="gsi-signed">
        <p className="gsi-signed__status" role="status">
          Zalogowano przez Google
          {me.data?.email ? (
            <>
              <br />
              <span className="gsi-signed__email">{me.data.email}</span>
            </>
          ) : null}
        </p>
        {showSignOut ? (
          <Button
            block
            variant="secondary"
            disabled={signOut.isPending}
            onClick={() => signOut.mutate()}
          >
            {signOut.isPending ? "Wylogowywanie…" : "Wyloguj się"}
          </Button>
        ) : null}
        {signOut.isError ? (
          <p className="gsi-msg gsi-msg--error" role="alert">
            Nie udało się wylogować. Spróbuj ponownie.
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className={appearance === "brand" ? "gsi-wrap gsi-wrap--brand" : "gsi-wrap"}>
      <div ref={slot} className="gsi-slot" />
      {signIn.isPending ? (
        <p className="gsi-msg" role="status">
          Logowanie…
        </p>
      ) : null}
      {signIn.isError ? (
        <p className="gsi-msg gsi-msg--error" role="alert">
          Nie udało się zalogować. Spróbuj ponownie.
        </p>
      ) : null}
      {loadError ? (
        <p className="gsi-msg gsi-msg--error" role="alert">
          Nie udało się wczytać logowania Google. Sprawdź połączenie.
        </p>
      ) : null}
    </div>
  );
}
