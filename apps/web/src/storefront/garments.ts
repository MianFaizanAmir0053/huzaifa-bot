import { isPale, swatch } from "./colors";

// A piece without a photo yet is shown as a line drawing of what it is, in its colour when the shop has noted one.
// The drawings are in (store)/_components/garments.svg, one group per name.

export const GARMENTS = [
  "tee", "polo", "shirt", "sweatshirt", "sweater", "hoodie", "zipper", "jacket", "puffer",
  "joggers", "cargo", "jeans", "pants", "shorts", "tracksuit", "socks", "belt", "cap", "hanger",
] as const;
export type Garment = (typeof GARMENTS)[number];

// `cloth`: the fill, null when no colour is noted. `pale`: the lines on it are dark.
export type Drawing = { garment: Garment; cloth: string | null; pale: boolean };

// The first word that fits decides, so "sweatshirt" and "polo shirt" come before "shirt".
const KINDS: readonly (readonly [RegExp, Garment])[] = [
  [/\bpuffer\b/, "puffer"],
  [/\btrack ?suit\b|\bco-?ord\b|\bsuit\b/, "tracksuit"],
  [/\bcargo\b/, "cargo"],
  [/\b(?:polo|rugby)\b/, "polo"],
  [/\bt-? ?shirt\b|\btee\b/, "tee"],
  [/\bhoodie\b/, "hoodie"],
  [/\bzipper\b/, "zipper"],
  [/\b(?:sweat ?shirt|mock neck|fleece)\b/, "sweatshirt"],
  [/\b(?:sweater|cardigan|pullover)\b/, "sweater"],
  [/\b(?:jacket|jkt|coat|blazer)\b/, "jacket"],
  [/\bshirt\b/, "shirt"],
  [/\bjeans?\b/, "jeans"],
  [/\b(?:pants?|chinos?)\b/, "pants"],
  [/\b(?:trousers?|joggers?|pajamas?|pyjamas?)\b/, "joggers"],
  [/\b(?:shorts?|boxers?)\b/, "shorts"],
  [/\bsocks?\b/, "socks"],
  [/\bbelts?\b/, "belt"],
  [/\b(?:caps?|hats?|beanies?)\b/, "cap"],
];

const kindOf = (text: string) => KINDS.find(([word]) => word.test(text))?.[1];

export function garmentFor(category: string, name = ""): Garment {
  const kind = category.toLowerCase();
  // The shop files most puffers under jackets.
  if (/\bjacket\b/.test(kind) && /\bpuffer\b/i.test(name)) return "puffer";
  return kindOf(kind) ?? kindOf(name.toLowerCase()) ?? "hanger";
}

export function drawingOf(item: { category: string; name: string; color: string | null }): Drawing {
  const garment = garmentFor(item.category, item.name);
  const cloth = item.color ? swatch(item.color) : "";
  // A mix of colours has no one fill.
  return cloth.startsWith("#") ? { garment, cloth, pale: isPale(item.color!) } : { garment, cloth: null, pale: false };
}
