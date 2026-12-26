import { colorOf } from "../catalog/vocabulary";

// A swatch for a colour as the owner wrote it ("Bottle Green"): by exact name first, then by its colour family.

const NAMED: Record<string, string> = {
  "bottle green": "#1f4a3a",
  "dark green": "#1f4a3a",
  "sea green": "#4f9e8f",
  mint: "#a9d8c0",
  emerald: "#1c7a57",
  olive: "#6b7040",
  "navy blue": "#1f2b52",
  navy: "#1f2b52",
  "royal blue": "#2743a8",
  "sky blue": "#8fb4d4",
  "light blue": "#a3c0d8",
  "ice blue": "#c3d6e2",
  "mid blue": "#4a6f9e",
  "dark blue": "#25375f",
  indigo: "#31406b",
  teal: "#1f6f74",
  turquoise: "#36a9ab",
  ferozi: "#36a9ab",
  "dusty pink": "#c98b94",
  "hot pink": "#d8387f",
  "baby pink": "#f2c1cd",
  peach: "#e5ab8c",
  coral: "#e5735c",
  rust: "#a84e2c",
  lilac: "#9d8bbf",
  lavender: "#b7a8d9",
  plum: "#5b2a52",
  mauve: "#94707f",
  burgundy: "#5e1a2c",
  wine: "#5a1a2e",
  ivory: "#efe6d2",
  cream: "#f1e7cd",
  beige: "#d9c6a5",
  "off white": "#f3eee2",
  "off-white": "#f3eee2",
  fawn: "#cdb389",
  camel: "#b08a5b",
  skin: "#e0bfa3",
  khaki: "#9d8e62",
  charcoal: "#44474d",
  "dark grey": "#4d5056",
  "smoke grey": "#8b8983",
  "light grey": "#c8cacd",
  silver: "#b9bcc4",
  ash: "#8d9096",
  mustard: "#c8922b",
  lemon: "#efdf5a",
  magenta: "#b3246f",
  chocolate: "#4b2e20",
  coffee: "#5a4130",
};

const FAMILY: Record<string, string> = {
  red: "#b3202c",
  maroon: "#7a1f34",
  black: "#202124",
  white: "#f6f5f1",
  offwhite: "#efe6d2",
  blue: "#2a56a8",
  navy: "#1f2b52",
  skyblue: "#8fb4d4",
  green: "#23744a",
  olive: "#6b7040",
  yellow: "#e3c130",
  mustard: "#c8922b",
  orange: "#d9732b",
  pink: "#d992a2",
  purple: "#6a3f8c",
  brown: "#6b4630",
  grey: "#8a8d95",
  gold: "#b8933a",
};

const MULTI = "conic-gradient(#a8232d, #c8922b, #23744a, #24337a, #a8232d)";

export function swatch(color: string): string {
  const name = color.trim().toLowerCase();
  if (NAMED[name]) return NAMED[name];
  const words = name.split(/[\s/,&-]+/).filter(Boolean);
  // "Maroon and gold" is maroon first; in "light green" the colour is the last word.
  const pair = /[/,&]|\band\b/.test(name);
  for (const word of pair ? words : [...words].reverse()) {
    if (NAMED[word]) return NAMED[word];
    const family = colorOf(word);
    if (family === "multi") return MULTI;
    if (family && FAMILY[family]) return FAMILY[family];
  }
  return MULTI;
}

// Text and borders on top of a swatch need to know whether it's light.
export function isPale(color: string): boolean {
  const value = swatch(color);
  if (!value.startsWith("#")) return false;
  const number = parseInt(value.slice(1), 16);
  return 0.299 * ((number >> 16) & 255) + 0.587 * ((number >> 8) & 255) + 0.114 * (number & 255) > 170;
}
