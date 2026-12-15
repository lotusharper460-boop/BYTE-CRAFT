"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Role theming for the Byte Craft quiz platform.
 *
 * Light/dark mode was removed — the product ships one theme (ink black).
 * This provider pins the dark theme and keeps the previous API shape so
 * consumers keep compiling while the toggle UI is gone.
 */
export type ThemeRole = "admin" | "student";
export type RoleTheme = "light" | "dark";

type Ctx = {
  theme: RoleTheme | null;
  setTheme: (t: RoleTheme) => void;
};

const RoleThemeContext = React.createContext<Ctx>({
  theme: "dark",
  setTheme: () => {},
});

export function useRoleTheme(): Ctx {
  return React.useContext(RoleThemeContext);
}

type Props = {
  role: ThemeRole;
  className?: string;
  children: React.ReactNode;
};

export function RoleThemeProvider({ role, className, children }: Props) {
  React.useEffect(() => {
    const el = document.documentElement;
    // Single theme: always ink black. Never navy.
    el.classList.add("dark");
    el.classList.remove("navy");
    el.style.colorScheme = "dark";
  }, []);

  return (
    <RoleThemeContext.Provider value={{ theme: "dark", setTheme: () => {} }}>
      <div
        data-role-theme={role}
        suppressHydrationWarning
        className={cn(className ?? "contents", "dark")}
      >
        {children}
      </div>
    </RoleThemeContext.Provider>
  );
}
