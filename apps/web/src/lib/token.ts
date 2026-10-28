const KEY = "bottlemap.developerToken";

// The token lives only in sessionStorage so it disappears when the tab is closed.
export function loadToken(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(KEY, token);
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage unavailable (private mode): the token stays in memory only.
  }
}
