// Light or dark: what the switch in this browser was last set to, or else what the phone or computer is set to. Without
// JavaScript the pages are dark.
export type Theme = "light" | "dark";

// Also colours the browser's own bar on a phone. It goes into the page as text (below), so it stands on its own: nothing
// from outside it.
export function applyTheme(picked?: Theme | null) {
  if (!picked) {
    try {
      picked = localStorage.getItem("theme") as Theme | null;
    } catch {
      // Storage is blocked: the device decides.
    }
  }
  const dark = picked ? picked !== "light" : !matchMedia("(prefers-color-scheme: light)").matches;
  document.documentElement.classList.toggle("dark", dark);
  let bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!bar) {
    bar = document.createElement("meta");
    bar.name = "theme-color";
    document.head.append(bar);
  }
  // The shop's website is on white, everything behind the login and the workers' photo page on grey.
  bar.content = dark ? "#000000" : /^\/(?:admin|login|photos)/.test(location.pathname) ? "#dbdbdb" : "#ffffff";
}

// Runs in <head> (app/layout.tsx), before the first paint, so no page flashes up in the other one first.
export const THEME_SCRIPT = `(${applyTheme})()`;

export function switchTheme() {
  const next: Theme = document.documentElement.classList.contains("dark") ? "light" : "dark";
  try {
    // Back to the device's own setting: nothing to remember, so the pages follow it again.
    if ((next === "light") === matchMedia("(prefers-color-scheme: light)").matches) localStorage.removeItem("theme");
    else localStorage.setItem("theme", next);
  } catch {
    // It holds until the next page load.
  }
  applyTheme(next);
}
