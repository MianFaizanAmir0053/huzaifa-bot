import { normalizeText, tokenize } from "./vocabulary";

// How a piece is cut, which the till doesn't record: its neck, sleeves, zip and fit. Customers ask for it ("collar wali",
// "gol gala", "full bazu"), the shop writes it down (catalog/facts.ts), and some names say it ("V Neck Sweater").

type Entry = {
  // As it stands after "these have …" ("a collar") or, with `are`, after "these are …" ("sleeveless").
  en: string;
  short: string;
  ur: string;
  are?: true;
  // A piece that has this has none of those.
  rulesOut?: readonly string[];
  words: readonly string[];
};

const TABLE = {
  collar: { en: "a collar", short: "collar", ur: "کالر", rulesOut: ["roundneck", "vneck"], words: ["collar", "collars", "collared", "coller", "kolar", "caller", "کالر"] },
  roundneck: {
    en: "a round neck", short: "round neck", ur: "گول گلے", rulesOut: ["collar", "vneck", "highneck", "hood"],
    words: ["round neck", "round necks", "crew neck", "crewneck", "o neck", "gol neck", "round gala", "round gale", "gol gala", "gol gale", "gol galay", "gole gala", "گول گلا", "گول گلے", "راؤنڈ نیک", "راونڈ نیک"],
  },
  vneck: { en: "a V neck", short: "V neck", ur: "وی نیک", rulesOut: ["collar", "roundneck", "highneck", "hood"], words: ["v neck", "v necks", "v shape neck", "v gala", "v gale", "v galay", "وی نیک", "وی گلا", "وی گلے"] },
  highneck: { en: "a high neck", short: "high neck", ur: "ہائی نیک", rulesOut: ["roundneck", "vneck"], words: ["high neck", "high necks", "turtle neck", "turtleneck", "mock neck", "mockneck", "roll neck", "funnel neck", "ہائی نیک"] },
  hood: { en: "a hood", short: "hood", ur: "ہڈ", words: ["hood", "hooded", "ہڈ والی", "ہڈ والا"] },
  halfzip: { en: "a half zip", short: "half zip", ur: "ہاف زپ", rulesOut: ["fullzip"], words: ["half zip", "half zipper", "quarter zip", "1 4 zip", "1 2 zip", "aadhi zip", "ہاف زپ"] },
  fullzip: { en: "a full zip", short: "full zip", ur: "فل زپ", rulesOut: ["halfzip"], words: ["full zip", "full zipper", "zip up", "فل زپ"] },
  fullsleeves: {
    en: "full sleeves", short: "full sleeves", ur: "پوری آستین", rulesOut: ["halfsleeves", "sleeveless"],
    words: ["full sleeves", "full sleeve", "full sleeved", "long sleeves", "long sleeve", "long sleeved", "full bazu", "full bazo", "full bazoo", "full baazu", "poore bazu", "pore bazu", "full asteen", "poori asteen", "puri asteen", "pori asteen", "lambi asteen", "پوری آستین", "فل آستین", "فل سلیوز", "لمبی آستین", "فل بازو"],
  },
  halfsleeves: {
    en: "half sleeves", short: "half sleeves", ur: "آدھی آستین", rulesOut: ["fullsleeves", "sleeveless"],
    words: ["half sleeves", "half sleeve", "half sleeved", "short sleeves", "short sleeve", "short sleeved", "half bazu", "half bazo", "half bazoo", "half baazu", "aadhe bazu", "adhe bazu", "half asteen", "aadhi asteen", "adhi asteen", "choti asteen", "آدھی آستین", "ہاف آستین", "ہاف سلیوز", "ہاف بازو"],
  },
  sleeveless: { en: "sleeveless", short: "sleeveless", ur: "بغیر آستین", are: true, rulesOut: ["fullsleeves", "halfsleeves"], words: ["sleeveless", "sleeve less", "without sleeves", "without sleeve", "no sleeves", "bina asteen", "bagair asteen", "bina bazu", "bagair bazu", "بغیر آستین"] },
  slim: { en: "slim fit", short: "slim fit", ur: "سلم فٹ", are: true, rulesOut: ["baggy", "bootcut"], words: ["slim", "slim fit", "slimfit", "سلم فٹ"] },
  skinny: { en: "skinny", short: "skinny", ur: "سکنی", are: true, rulesOut: ["baggy", "bootcut"], words: ["skinny", "skinny fit", "سکنی"] },
  straight: { en: "straight fit", short: "straight fit", ur: "سٹریٹ فٹ", are: true, rulesOut: ["skinny", "bootcut"], words: ["straight", "straight fit", "straight cut", "سٹریٹ"] },
  baggy: { en: "baggy", short: "baggy", ur: "بیگی", are: true, rulesOut: ["slim", "skinny"], words: ["baggy", "baggy fit", "loose fit", "relaxed fit", "oversized", "oversize", "over size", "over sized", "khuli fitting", "بیگی", "اوور سائز"] },
  bootcut: { en: "bootcut", short: "bootcut", ur: "بوٹ کٹ", are: true, rulesOut: ["slim", "skinny", "straight"], words: ["bootcut", "boot cut", "بوٹ کٹ"] },
} satisfies Record<string, Entry>;

export type Look = keyof typeof TABLE;
export const LOOKS: Record<Look, Entry> = TABLE;
const ALL = Object.keys(TABLE) as Look[];

// "roundneck", and "nocollar" for what it must not have.
export const lookWord = (look: Look, not = false): string => `${not ? "no" : ""}${look}`;

// "Roundneck", written together, as well.
const PHRASES = new Map<string, Look>(ALL.flatMap((look) => [...LOOKS[look].words.map(normalizeText), look].map((words) => [words, look] as const)));
const LONGEST = Math.max(...[...PHRASES.keys()].map((phrase) => phrase.split(" ").length));

const words = (...list: string[]) => new Set(list.map(normalizeText));
const NOT_BEFORE = words("no", "not", "non", "without", "bina", "bagair", "baghair", "bghair", "بغیر", "بنا");
const NOT_AFTER = words("bagair", "baghair", "bghair", "bina", "بغیر", "بنا");
const NAHI = words("nahi", "nahin", "nhi", "nai", "na", "نہیں", "نہ");
const UNWANTED = words("chahiye", "chahye", "chaiye", "chahie", "ho", "honi", "hona", "چاہیے", "چاہئے", "ہو");
const KE = words("ke", "k", "kay", "کے");
const WALI = words("wala", "wali", "wale", "walay", "والا", "والی", "والے");

function phraseAt(tokens: readonly string[], at: number): { look: Look; length: number } | null {
  for (let length = Math.min(LONGEST, tokens.length - at); length > 0; length -= 1) {
    const look = PHRASES.get(tokens.slice(at, at + length).join(" "));
    if (look) return { look, length };
  }
  return null;
}

export type LookPlace = { look: Look; not: boolean; length: number };

// Where a text names one, by its first word. "No collar" and "collar ke baghair" take the words around it too. A customer
// who writes "collar nahi hai?" asks for one; in what the shop writes (`byShop`) it means that there is none.
export function readLooks(tokens: readonly string[], byShop = false): Map<number, LookPlace> {
  const places = new Map<number, LookPlace>();
  for (let at = 0; at < tokens.length; ) {
    const negated = NOT_BEFORE.has(tokens[at]!) && !phraseAt(tokens, at);
    const start = at + Number(negated);
    const found = phraseAt(tokens, start);
    if (!found) {
      at += 1;
      continue;
    }
    let end = start + found.length;
    const next = WALI.has(tokens[end] ?? "") ? end + 1 : end;
    const [first = "", second = ""] = tokens.slice(next, next + 2);
    let not = negated;
    if (KE.has(tokens[end] ?? "") && NOT_AFTER.has(tokens[end + 1] ?? "")) [not, end] = [true, end + 2];
    else if (NAHI.has(first) && (byShop || UNWANTED.has(second))) [not, end] = [true, next + 1 + Number(UNWANTED.has(second))];
    places.set(at, { look: found.look, not, length: end - at });
    at = end;
  }
  return places;
}

export type Looks = { has: Set<Look>; hasNot: Set<Look> };
export const noLooks = (): Looks => ({ has: new Set(), hasNot: new Set() });

// What a text of the shop says.
export function looksSaid(text: string): Looks {
  const looks = noLooks();
  for (const clause of clausesOf(text)) for (const { look, not } of readLooks(tokenize(clause), true).values()) (not ? looks.hasNot : looks.has).add(look);
  return looks;
}

const excludes = (a: Look, b: Look) => Boolean(LOOKS[a].rulesOut?.includes(b) || LOOKS[b].rulesOut?.includes(a));

// true: it has it. false: it doesn't. undefined: nobody wrote it down.
export function stateIn({ has, hasNot }: Looks, look: Look): boolean | undefined {
  if (has.has(look)) return true;
  if (hasNot.has(look) || [...has].some((other) => LOOKS[other].rulesOut?.includes(look))) return false;
  return undefined;
}

export const contradicts = (known: Looks, said: Looks): boolean =>
  [...said.has].some((look) => known.hasNot.has(look) || (!known.has.has(look) && [...known.has].some((other) => excludes(look, other)))) || [...said.hasNot].some((look) => known.has.has(look));

// `known` comes from the better source: what `said` adds to it, without what it contradicts.
export function addLooks(known: Looks, said: Looks): Looks {
  const has = [...said.has].filter((look) => !known.hasNot.has(look) && (known.has.has(look) || ![...known.has].some((other) => excludes(look, other))));
  return { has: new Set([...known.has, ...has]), hasNot: new Set([...known.hasNot, ...[...said.hasNot].filter((look) => !known.has.has(look))]) };
}

// "Round neck, no collar. Full sleeves and thick": one thing at a time.
export const clausesOf = (text: string): string[] =>
  text
    .split(/[,;،۔\n]+|\.(?=\s|$)|\s+(?:and|aur|or|اور)\s+/iu)
    .map((clause) => clause.trim())
    .filter(Boolean);

const NEGATION = new Set([...NOT_BEFORE, ...NAHI]);
const ALONG_WITH = words("with", "under", "over", "like", "inside", "below", "for", "sath", "saath", "ساتھ");

// The other words of what the shop writes of a piece: its fabric, a colour, a brand. A clause that says what it is not adds
// none, nor what comes after "goes with".
export const wordsSaid = (text: string): string[] =>
  clausesOf(text).flatMap((clause) => {
    const tokens = tokenize(clause);
    const cut = new Set([...readLooks(tokens, true)].flatMap(([at, { length }]) => Array.from({ length }, (_, word) => at + word)));
    const rest = tokens.filter((_, at) => !cut.has(at));
    const other = rest.findIndex((token) => ALONG_WITH.has(token));
    return rest.some((token) => NEGATION.has(token)) ? [] : other < 0 ? rest : rest.slice(0, other);
  });
