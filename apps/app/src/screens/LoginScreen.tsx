import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useMe } from "../api/queries";
import { GoogleSignIn } from "../components/GoogleSignIn";
import { ArrowRight } from "../components/OnboardingArt";
import { ZwrotkaLogo } from "../components/ZwrotkaLogo";
import { config } from "../config";
import { ONBOARDING_ENTRY } from "../lib/onboarding";
import "./onboarding.css";

/**
 * /zaloguj – the step between the landing page and the app itself. The landing explains what
 * Zwrotka is; here the user signs in with Google (so bons and favourites follow them to the next
 * device) and only then enters the app. Signing in stays optional: the app works anonymously,
 * and when Google sign-in is not configured this is just the door into the app.
 */
export default function LoginScreen() {
  const navigate = useNavigate();
  const me = useMe();
  const signedIn = me.data?.googleLinked === true;

  // Entering the app is the point of this screen, so a finished sign-in continues on its own.
  useEffect(() => {
    if (signedIn) navigate(ONBOARDING_ENTRY, { replace: true });
  }, [signedIn, navigate]);

  const enter = () => navigate(ONBOARDING_ENTRY, { replace: true });

  return (
    <main className="ob-phone ob-phone--brand ob-phone--signin">
      <div className="ob-signin-stage">
        <ZwrotkaLogo size={36} />
        <div className="ob-brand">
          <h1 className="ob-brand__word">zwrotka</h1>
          <p className="ob-brand__slogan">Oddaj. Odzyskaj. Powtórz.</p>
          <p className="ob-brand__tagline">
            Zaloguj się, żeby mieć swoje bony, punkty i ulubione automaty na każdym urządzeniu.
          </p>
        </div>
      </div>

      <div className="ob-signin-actions">
        {config.googleClientId ? (
          <>
            <div className="ob-google-plate">
              <GoogleSignIn appearance="brand" />
            </div>
            <button type="button" className="ob-skip ob-skip--light" onClick={enter}>
              Kontynuuj bez konta
            </button>
          </>
        ) : (
          <button type="button" className="ob-cta ob-cta--lime" onClick={enter}>
            Wejdź do aplikacji <ArrowRight />
          </button>
        )}
      </div>
    </main>
  );
}
