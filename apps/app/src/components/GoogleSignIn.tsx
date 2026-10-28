import { useEffect, useRef, useState } from "react";
import { useMe, useSignInWithGoogle } from "../api/queries";
import { config } from "../config";
import { renderGoogleButton } from "../lib/googleSignIn";

/**
 * Sign-in with Google, or who is signed in once it has happened.
 *
 * Renders nothing when VITE_GOOGLE_CLIENT_ID is unset, which mirrors the server: without a
 * client id the API leaves /v1/auth/google unregistered, so offering the button would only
 * produce a 404.
 */
export function GoogleSignIn() {
  const me = useMe();
  const signIn = useSignInWithGoogle();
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
    void renderGoogleButton(
      slot.current,
      clientId,
      (idToken) => {
        if (!cancelled) submit.current(idToken);
      },
      (err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
      },
    ).catch((err: unknown) => {
      if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      cancelled = true;
    };
    // Only re-run when signing in becomes possible or unnecessary.
  }, [clientId, signedIn]);

  if (!clientId) return null;

  if (signedIn) {
    return (
      <p className="muted small" style={{ margin: 0 }}>
        Zalogowano przez Google{me.data?.email ? ` jako ${me.data.email}` : ""}.
      </p>
    );
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div ref={slot} />
      {signIn.isPending ? (
        <p className="muted small" style={{ margin: 0 }} role="status">
          Logowanie…
        </p>
      ) : null}
      {signIn.isError ? (
        <p className="muted small" style={{ margin: 0 }} role="alert">
          Nie udało się zalogować. Spróbuj ponownie.
        </p>
      ) : null}
      {loadError ? (
        <p className="muted small" style={{ margin: 0 }} role="alert">
          Nie udało się wczytać logowania Google. Sprawdź połączenie.
        </p>
      ) : null}
    </div>
  );
}
