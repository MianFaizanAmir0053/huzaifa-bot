import type { Language } from "@huzaifa/contracts";
import { LOOKS, looksSaid, readLooks, stateIn, type Look } from "./looks";
import { roleOf } from "./outfit";
import type { CatalogItem } from "./search";
import { categoryOf, fabricOf, tokenize } from "./vocabulary";
import { brandPlaces, brandsNamed, isOfBrand, isOfFabric, looksOf } from "./words";

// What a customer wants a piece to be, besides its kind, colour and size: "fleece", "collar wali", "Levi's ya Nike". The
// search finds the closest pieces; here is what those don't have, or what nobody wrote down, so that a reply says it
// instead of passing them off as what was asked for.

export type Wish =
  // Any of several will do: "Levi's ya Nike", "round neck ya V neck".
  | { kind: "look"; options: readonly { look: Look; not: boolean }[] }
  | { kind: "fabric"; options: readonly string[] }
  | { kind: "brand"; options: readonly { brand: string; typed: string }[] };

export function wishesIn(text: string): Wish[] {
  const tokens = tokenize(text);
  const ofBrand = brandPlaces(tokens);
  const places = readLooks(tokens.map((token, at) => (ofBrand.has(at) ? "" : token)));
  const ofLook = new Set([...places].flatMap(([at, { length }]) => Array.from({ length }, (_, word) => at + word)));
  const looks: { look: Look; not: boolean }[][] = [];
  for (const { look, not } of places.values()) {
    if (looks.flat().some((said) => said.look === look)) continue;
    // No piece has both a collar and a round neck: either will do.
    const other = not ? undefined : looks.find((options) => options.some((said) => !said.not && (LOOKS[said.look].rulesOut?.includes(look) || LOOKS[look].rulesOut?.includes(said.look))));
    if (other) other.push({ look, not });
    else looks.push([{ look, not }]);
  }
  // "Jeans" are a garment here, not the denim they're made of.
  const fabrics = [...new Set(tokens.flatMap((token, at) => (ofBrand.has(at) || ofLook.has(at) || categoryOf(token) ? [] : (fabricOf(token) ?? []))))];
  const brands = brandsNamed(tokens).filter(({ brand }, at, all) => all.findIndex((other) => other.brand === brand) === at);
  return [
    ...(fabrics.length ? [{ kind: "fabric" as const, options: fabrics }] : []),
    ...looks.map((options) => ({ kind: "look" as const, options })),
    ...(brands.length ? [{ kind: "brand" as const, options: brands }] : []),
  ];
}

// Jeans have none of these, and nobody has to write that down.
const OF_UPPERS: readonly Look[] = ["collar", "roundneck", "vneck", "highneck", "hood", "halfzip", "fullsleeves", "halfsleeves", "sleeveless"];
function hasLook(piece: CatalogItem, look: Look): boolean | undefined {
  const role = OF_UPPERS.includes(look) ? roleOf(piece) : null;
  return stateIn(looksOf(piece), look) ?? (role === "bottom" || role === "extra" ? false : undefined);
}

// Whether a piece is what they wish: undefined when nobody wrote it down, which is neither a yes nor a no.
export function grants(piece: CatalogItem, wish: Wish): boolean | undefined {
  const states =
    wish.kind === "look"
      ? wish.options.map(({ look, not }) => {
          const has = hasLook(piece, look);
          return has === undefined ? undefined : has !== not;
        })
      : wish.kind === "fabric"
        ? wish.options.map((fabric) => isOfFabric(piece, fabric))
        : wish.options.map(({ brand }) => isOfBrand(piece, brand));
  return states.includes(true) ? true : states.includes(undefined) ? undefined : false;
}

export type Gap = {
  wish: Wish;
  // "no": none of the pieces has it. "unsure": nobody wrote down whether one of them does. "apart": some have it, but none
  // has all that they asked for.
  state: "no" | "unsure" | "apart";
};

// What has to be said when these pieces are shown to somebody with these wishes. Nothing, when one of them is all of it.
export function gapsOf(pieces: readonly CatalogItem[], wishes: readonly Wish[]): Gap[] {
  if (!pieces.length || !wishes.length) return [];
  // The till's names carry the brand: one that names none isn't of the brand they want.
  const has = (piece: CatalogItem, wish: Wish) => grants(piece, wish) ?? (wish.kind === "brand" ? false : undefined);
  const gaps = (among: readonly CatalogItem[]) =>
    wishes.flatMap((wish): Gap[] => {
      const states = among.map((piece) => has(piece, wish));
      return states.includes(true) ? [] : [{ wish, state: states.includes(undefined) ? "unsure" : "no" }];
    });
  // One that may still be all of it: only what nobody wrote down stands in the way.
  const open = pieces.filter((piece) => wishes.every((wish) => has(piece, wish) !== false));
  if (open.some((piece) => wishes.every((wish) => has(piece, wish)))) return [];
  if (open.length) return gaps(open).length ? gaps(open) : gaps(open.slice(0, 1));
  return gaps(pieces).length ? gaps(pieces) : wishes.map((wish) => ({ wish, state: "apart" }));
}

// Of several kinds asked for at once ("fleece hoodie aur collar wali shirt"), where nobody can tell which wish is for which:
// those that none of the pieces has.
export const gapsAmongKinds = (pieces: readonly CatalogItem[], wishes: readonly Wish[]): Gap[] => wishes.flatMap((wish) => gapsOf(pieces, [wish]));

const title = (word: string) => word.replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase());
const SPELT: Record<string, string> = { "levi s": "Levi's", levis: "Levi's", levi: "Levi's", ck: "CK", lv: "LV", tnf: "TNF", rl: "RL", dg: "D&G", "d and g": "D&G" };
const FABRICS_IN_URDU: Record<string, string> = { fleece: "فلیس", cotton: "کاٹن", leather: "لیدر", wool: "اون", denim: "ڈینم", silk: "ریشم", lawn: "لان", velvet: "مخمل", linen: "لینن" };

const spellingOf = ({ typed }: { typed: string }) => SPELT[typed] ?? title(typed);
const OR: Record<Language, string> = { en: " or ", roman_ur: " ya ", ur: " یا " };

// The wish alone: "collar", "fleece", "Levi's ya Nike".
export function wishLabel(wish: Wish, language: Language): string {
  const names =
    wish.kind === "look"
      ? wish.options.map(({ look, not }) => {
          const name = language === "ur" ? LOOKS[look].ur : LOOKS[look].short;
          return not ? { en: `no ${name}`, roman_ur: `bina ${name}`, ur: `بغیر ${name}` }[language] : name;
        })
      : wish.kind === "fabric"
        ? wish.options.map((fabric) => (language === "ur" ? (FABRICS_IN_URDU[fabric] ?? fabric) : fabric))
        : wish.options.map(spellingOf);
  return names.join(OR[language]);
}

// As it is said of pieces: "with a collar", "collar wali", "کالر والی".
function wished(wish: Wish, language: Language): string {
  const label = wishLabel(wish, language);
  if (language === "en") {
    if (wish.kind === "fabric") return `in ${label}`;
    if (wish.kind === "brand") return `from ${label}`;
    return wish.options.map(({ look, not }) => (not ? `without ${LOOKS[look].en}` : "are" in LOOKS[look] ? `in ${LOOKS[look].short}` : `with ${LOOKS[look].en}`)).join(" or ");
  }
  if (language === "roman_ur") return `${label} ${wish.kind === "fabric" ? "mein" : wish.kind === "brand" ? "ki" : "wali"}`;
  return `${label} ${wish.kind === "fabric" ? "میں" : wish.kind === "brand" ? "کی" : "والی"}`;
}

const first = (text: string) => text.replace(/^\p{L}/u, (letter) => letter.toUpperCase());

// The look these pieces have in place of the one they don't: "round neck", when all of them do.
function insteadOf(gap: Gap, pieces: readonly CatalogItem[]): Look | undefined {
  if (gap.wish.kind !== "look" || gap.state !== "no") return undefined;
  const { options } = gap.wish;
  return (Object.keys(LOOKS) as Look[]).find((look) => options.every((wanted) => !wanted.not && LOOKS[look].rulesOut?.includes(wanted.look)) && pieces.every((piece) => looksOf(piece).has.has(look)));
}

// The gaps in words, for a reply that no model wrote, or whose model left them out.
export function gapLine(gaps: readonly Gap[], pieces: readonly CatalogItem[], language: Language): string {
  const of = (state: Gap["state"]) => gaps.filter((gap) => gap.state === state);
  const lines: string[] = [];
  const no = of("no");
  if (no.length) {
    const what = no.map(({ wish }) => wished(wish, language)).join(OR[language]);
    const instead = no.map((gap) => insteadOf(gap, pieces)).find((look) => look !== undefined);
    const have = instead && (language === "ur" ? LOOKS[instead].ur : LOOKS[instead].short);
    lines.push(
      {
        en: `Sorry, we have none of these ${what} right now${have ? `: they're ${have}` : ""}.`,
        roman_ur: `${first(what)} abhi nahi hai${have ? `, ye ${have} hain` : ""}.`,
        ur: `${what} ابھی نہیں ہے${have ? `، یہ ${have} والی ہیں` : ""}۔`,
      }[language],
    );
  }
  const unsure = of("unsure");
  if (unsure.length) {
    const what = unsure.map(({ wish }) => wishLabel(wish, language)).join({ en: " and ", roman_ur: " aur ", ur: " اور " }[language]);
    lines.push(
      {
        en: `${first(what)}: that isn't written here for these, so tell me which one you like and our team will check.`,
        roman_ur: `${first(what)} ka in ke saath likha nahi hai: jo pasand aaye bata dein, team check kar legi.`,
        ur: `${what} کا ان کے ساتھ لکھا نہیں ہے: جو پسند آئے بتا دیں، ٹیم چیک کر لے گی۔`,
      }[language],
    );
  }
  const apart = of("apart");
  if (apart.length) {
    const what = apart.map(({ wish }) => wishLabel(wish, language)).join(" + ");
    lines.push(
      {
        en: `Sorry, we don't have ${what} together in one piece right now. These are the closest.`,
        roman_ur: `${first(what)} ek hi piece mein abhi nahi hai, ye sab se qareeb hain.`,
        ur: `${what} ایک ہی پیس میں ابھی نہیں ہے، یہ سب سے قریب ہیں۔`,
      }[language],
    );
  }
  return lines.join(" ");
}

const SENTENCE_ENDS = /(?<=[.!?۔؟\n])\s*|(?<=\p{Extended_Pictographic})\s+/u;
export const sentencesOf = (text: string): string[] => text.split(SENTENCE_ENDS).map((sentence) => sentence.trim()).filter(Boolean);
const NOT = /(?<![\p{L}\p{N}])(?:nah?i+n?|nai|nhi|no|none|not|without|bina|bagh?air|sorry|\p{L}+n['’]?t|نہیں|بغیر|بنا|معذرت)(?![\p{L}\p{N}])/iu;
const LEFT = /(?<![\p{L}\p{N}])(?:team|check\w*|confirm\w*|record\w*|likh[aie]|written|maloom|pata|ٹیم|چیک|کنفرم|لکھا|معلوم)(?![\p{L}\p{N}])/iu;

// Whether a sentence speaks of a wish: by its own word, or by what a piece has in its place ("round neck hain" of a collar).
function speaksOf(sentence: string, wish: Wish): "itself" | "instead" | undefined {
  const tokens = tokenize(sentence);
  if (wish.kind === "fabric") return tokens.some((token) => wish.options.includes(fabricOf(token) ?? "")) ? "itself" : undefined;
  if (wish.kind === "brand") return brandsNamed(tokens).some(({ brand }) => wish.options.some((option) => option.brand === brand)) ? "itself" : undefined;
  const { has, hasNot } = looksSaid(sentence);
  if (wish.options.some(({ look }) => has.has(look) || hasNot.has(look))) return "itself";
  return wish.options.some(({ look, not }) => !not && [...has].some((other) => LOOKS[other].rulesOut?.includes(look))) ? "instead" : undefined;
}

const isQuestion = (sentence: string) => /[?؟]\s*$/.test(sentence);

const tellsOf = (sentence: string, { wish, state }: Gap): boolean => {
  const spoken = speaksOf(sentence, wish);
  if (!spoken) return false;
  if (state === "unsure") return spoken === "itself" && LEFT.test(sentence);
  return spoken === "instead" || NOT.test(sentence) || (state === "apart" && LEFT.test(sentence));
};

// The gaps a reply passes over in silence. Of wishes that no piece has together, one is enough.
export function untold(text: string, gaps: readonly Gap[]): Gap[] {
  const sentences = sentencesOf(text);
  const told = (gap: Gap) => sentences.some((sentence) => tellsOf(sentence, gap));
  const apart = gaps.filter(({ state }) => state === "apart");
  return [...gaps.filter((gap) => gap.state !== "apart" && !told(gap)), ...(apart.some(told) ? [] : apart)];
}

// "Ji bilkul, collar wali hain" when none has one, or a yes or no when nobody wrote it down.
const claims = (sentence: string, { wish, state }: Gap): boolean => {
  if (state === "apart" || isQuestion(sentence) || LEFT.test(sentence)) return false;
  const spoken = speaksOf(sentence, wish);
  return state === "no" ? spoken === "itself" && !NOT.test(sentence) : spoken !== undefined;
};
export const claimsAny = (text: string, gaps: readonly Gap[]): boolean => sentencesOf(text).some((sentence) => gaps.some((gap) => claims(sentence, gap)));

export const withoutClaims = (text: string, gaps: readonly Gap[]): string =>
  claimsAny(text, gaps) ? sentencesOf(text).filter((sentence) => !gaps.some((gap) => claims(sentence, gap))).join(" ") : text;

// Whether every word looked for is such a wish ("collar", "fleece"), and none names a brand or a piece.
export function onlyWishes(text: string): boolean {
  const tokens = tokenize(text);
  const places = readLooks(tokens);
  for (let at = 0; at < tokens.length; at += 1) {
    const look = places.get(at);
    if (look) at += look.length - 1;
    else if (!fabricOf(tokens[at]!)) return false;
  }
  return tokens.length > 0 && !brandPlaces(tokens).size;
}

// A reply put right by code, when its writer wouldn't: what isn't so taken out, and what they passed over said first.
export function honest(messages: readonly string[], gaps: readonly Gap[], pieces: readonly CatalogItem[], language: Language): string[] {
  const kept = messages.map((message) => withoutClaims(message, gaps)).filter((message) => message.trim());
  const silent = untold(kept.join("\n"), gaps);
  return silent.length ? [[gapLine(silent, pieces, language), kept[0]].filter(Boolean).join(" "), ...kept.slice(1)] : kept;
}

// For the model: what the pieces that were found lack.
export function gapNote(gaps: readonly Gap[], pieces: readonly CatalogItem[], language: Language): string {
  const names = (state: Gap["state"]) => gaps.filter((gap) => gap.state === state).map(({ wish }) => wishLabel(wish, "en")).join(", ");
  const parts = [
    names("no") && `none of the closest pieces has: ${names("no")}`,
    names("unsure") && `not recorded for them, so neither yes nor no: ${names("unsure")}`,
    names("apart") && `no single piece has all of: ${names("apart")}`,
  ].filter(Boolean);
  return `Of what they ask for, ${parts.join("; ")}. Say that first, in a few words of your own (like "${gapLine(gaps, pieces, language)}"), then show the closest ones: never open with "ji bilkul" or let them pass for what was asked.`;
}
