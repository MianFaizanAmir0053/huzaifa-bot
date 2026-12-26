"use client";

import { Moon, Sun } from "lucide-react";
import { useLayoutEffect, type ComponentProps } from "react";
import { applyTheme } from "@/lib/theme";

// Follows the phone's or computer's own setting while nothing is picked here, and what is picked in another tab.
export function ThemeKeeper() {
  useLayoutEffect(() => {
    const apply = () => applyTheme();
    // The script in <head> doesn't run on a page React builds itself (a 404), and while developing React puts <html> back
    // to how the server wrote it.
    apply();
    const device = matchMedia("(prefers-color-scheme: light)");
    device.addEventListener("change", apply);
    window.addEventListener("storage", apply);
    return () => {
      device.removeEventListener("change", apply);
      window.removeEventListener("storage", apply);
    };
  }, []);
  return null;
}

// What a tap leads to. The server can't know which it is, so both are there and the stylesheet shows one.
export const ThemeIcon = (props: ComponentProps<typeof Sun>) => (
  <>
    <Sun {...props} className="hidden dark:block" />
    <Moon {...props} className="dark:hidden" />
  </>
);
export const ThemeLabel = () => (
  <>
    <span className="hidden dark:inline">Light mode</span>
    <span className="dark:hidden">Dark mode</span>
  </>
);
