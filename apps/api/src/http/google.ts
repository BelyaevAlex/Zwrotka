import { createRemoteJWKSet, jwtVerify } from "jose";

/** The fields of a Google ID token this app relies on. */
export interface GoogleIdentity {
  /** Google's stable, unique account id. The only field safe to key a user on. */
  sub: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

/** Verifies a Google ID token, or rejects. Injectable so tests need no network and no real token. */
export type GoogleVerifier = (idToken: string) => Promise<GoogleIdentity>;

// Google documents both spellings of the issuer and uses them interchangeably.
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const JWKS_URL = new URL("https://www.googleapis.com/oauth2/v3/certs");

export class GoogleAuthError extends Error {}

/**
 * Verifier for real Google ID tokens: checks the signature against Google's published keys and
 * that the token was issued for this app (`aud`), which is what stops a token minted for some
 * other site being replayed here.
 *
 * The key set is fetched once and cached by `jose`, with its own rotation handling.
 */
export function googleVerifier(clientId: string): GoogleVerifier {
  const jwks = createRemoteJWKSet(JWKS_URL);
  return async (idToken) => {
    let payload;
    try {
      ({ payload } = await jwtVerify(idToken, jwks, { issuer: ISSUERS, audience: clientId }));
    } catch (cause) {
      throw new GoogleAuthError("Google ID token could not be verified", { cause });
    }
    const sub = typeof payload.sub === "string" ? payload.sub : null;
    if (!sub) throw new GoogleAuthError("Google ID token has no subject");
    const email = typeof payload.email === "string" ? payload.email : null;
    return {
      sub,
      email,
      // Google sends this as a boolean or the string "true" depending on the flow.
      emailVerified: payload.email_verified === true || payload.email_verified === "true",
      name: typeof payload.name === "string" ? payload.name : null,
    };
  };
}
