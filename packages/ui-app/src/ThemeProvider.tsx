import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export interface ThemeContextValue {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (p: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const THEME_STORAGE_KEY = "bm.theme";

function readStored(key: string): ThemePreference {
  try {
    const v = localStorage.getItem(key);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function systemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * Applies the theme: `data-theme` on <html> for an explicit user choice, no attribute for
 * "system" (theme.css then follows `prefers-color-scheme`).
 */
export function applyTheme(preference: ThemePreference, root: HTMLElement = document.documentElement): void {
  if (preference === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", preference);
}

export interface ThemeProviderProps {
  children: ReactNode;
  /** Initial preference; defaults to the stored choice or "system". */
  defaultPreference?: ThemePreference;
  storageKey?: string;
}

export function ThemeProvider({
  children,
  defaultPreference,
  storageKey = THEME_STORAGE_KEY,
}: ThemeProviderProps) {
  const [preference, setPref] = useState<ThemePreference>(() => defaultPreference ?? readStored(storageKey));
  const [system, setSystem] = useState<ResolvedTheme>(systemTheme);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystem(mq.matches ? "dark" : "light");
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => applyTheme(preference), [preference]);

  const setPreference = useCallback(
    (p: ThemePreference) => {
      setPref(p);
      try {
        if (p === "system") localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, p);
      } catch {
        // storage unavailable (private mode): keep in memory only
      }
    },
    [storageKey],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, resolved: preference === "system" ? system : preference, setPreference }),
    [preference, system, setPreference],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}
