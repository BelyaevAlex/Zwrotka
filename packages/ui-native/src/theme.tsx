import type { Theme } from "@bottlemap/tokens";
import React, { createContext, useContext, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { resolveTheme } from "./resolveTheme";

const ThemeContext = createContext<Theme>(resolveTheme("light"));

export interface ThemeProviderProps {
  /** Forces a scheme; by default the system color scheme is followed. */
  scheme?: "light" | "dark";
  children: ReactNode;
}

export function ThemeProvider({ scheme, children }: ThemeProviderProps) {
  const system = useColorScheme();
  const theme = resolveTheme(scheme ?? system);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
