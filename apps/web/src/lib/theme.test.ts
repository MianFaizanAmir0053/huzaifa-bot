import { afterEach, describe, expect, it, vi } from "vitest";
import { applyTheme, switchTheme, THEME_SCRIPT } from "./theme";

// A browser with a stored choice (or storage that refuses) on a device set to light or dark.
function browser({ stored = null as string | null, device = "dark", blocked = false, path = "/admin/orders" } = {}) {
  const store = new Map<string, string>(stored ? [["theme", stored]] : []);
  const refuse = () => {
    throw new Error("blocked");
  };
  const classes = new Set(["dark"]);
  const bars: { name: string; content: string }[] = [];
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => (blocked ? refuse() : (store.get(key) ?? null)),
    setItem: (key: string, value: string) => (blocked ? refuse() : store.set(key, value)),
    removeItem: (key: string) => (blocked ? refuse() : store.delete(key)),
  });
  vi.stubGlobal("location", { pathname: path });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes(`: ${device}`) }));
  vi.stubGlobal("document", {
    documentElement: { classList: { contains: (name: string) => classes.has(name), toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)) } },
    querySelector: () => bars[0] ?? null,
    createElement: () => ({ name: "", content: "" }),
    head: { append: (bar: (typeof bars)[number]) => bars.push(bar) },
  });
  return { look: () => `${classes.has("dark") ? "dark" : "light"} ${bars.map((bar) => bar.content)}`, stored: () => store.get("theme") ?? null };
}

const LIGHT = "light #dbdbdb";
const DARK = "dark #000000";

afterEach(() => vi.unstubAllGlobals());

describe("light or dark", () => {
  it("goes by the device until something is picked, also where storage is blocked", () => {
    for (const [settings, look] of [
      [{ device: "light" }, LIGHT],
      [{ device: "dark" }, DARK],
      [{ device: "light", stored: "dark" }, DARK],
      [{ device: "dark", stored: "light" }, LIGHT],
      [{ device: "light", blocked: true }, LIGHT],
    ] as const) {
      const page = browser(settings);
      applyTheme();
      applyTheme();
      expect(page.look(), JSON.stringify(settings)).toBe(look);
    }
  });

  it("has the browser's bar in white on the shop's website, which is on white in light mode", () => {
    for (const [path, light] of [["/", "#ffffff"], ["/product/le49", "#ffffff"], ["/login", "#dbdbdb"], ["/photos/abc", "#dbdbdb"]] as const) {
      const page = browser({ device: "light", path });
      applyTheme();
      expect(page.look(), path).toBe(`light ${light}`);
    }
  });

  it("does the same as a script in the page, with nothing else around it", () => {
    const page = browser({ device: "light" });
    new Function(THEME_SCRIPT)();
    expect(page.look()).toBe(LIGHT);
  });

  it("switches and remembers, and follows the device again once switched back to it", () => {
    const page = browser({ device: "light" });
    applyTheme();
    switchTheme();
    expect([page.look(), page.stored()]).toEqual([DARK, "dark"]);
    switchTheme();
    expect([page.look(), page.stored()]).toEqual([LIGHT, null]);
  });

  it("switches for this page where storage is blocked", () => {
    const page = browser({ blocked: true });
    applyTheme();
    switchTheme();
    expect(page.look()).toBe(LIGHT);
  });
});
