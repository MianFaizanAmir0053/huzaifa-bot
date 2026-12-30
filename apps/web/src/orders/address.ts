import { asciiDigits } from "../catalog/codes";
import { cityIn, withoutCity } from "./cities";
import { holdsDetails, PLACE_WORD, toldOnly, withoutFillers, withoutMobiles, type Told } from "./details";
import type { OrderDetails } from "./order";

// "House 7 hai", after a whole address, corrects a part of it and the rest still stands: a parcel for "House 7" alone
// arrives nowhere.

const NO_CODE = String.raw`(?!(?:me|se|ki|ka|ke|ko|hy|he|h|is|or|ya|na|ne|to|do)(?![\p{L}\p{N}]))`;
const NUMBER = String.raw`\.?\s*(?:(?:no|num|number|nambar|نمبر)\s*\.?\s*)?[:#.-]*\s*(?:[a-z]{1,2}\s?-?\s?)?\d{1,5}(?:\s?[-/]\s?[a-z0-9]{1,4})*[a-z]?(?![\p{L}\p{N}])`;
const LETTERS = String.raw`\s*[:#.-]?\s*${NO_CODE}(?:[ivx]{1,4}|[a-z]{1,2})(?![\p{L}\p{N}])`;

// The parts of an address that go by a number or a letter. The inner ones stand in front of the street.
const PARTS = [
  { words: "house|ghar|makan|h|گھر|مکان", inner: true },
  { words: "flat|apartment|appartment|apt|فلیٹ", inner: true },
  { words: "plot", inner: true },
  { words: "shop", inner: true },
  { words: "office", inner: true },
  { words: "room", inner: true },
  { words: "floor", inner: true, also: String.raw`(?:\d{1,2}\s?(?:st|nd|rd|th)|ground|first|second|third|fourth|fifth|top)\s+floor(?![\p{L}\p{N}])` },
  { words: "street|str|st|gali|galli|گلی", inner: true },
  { words: "lane", inner: true },
  { words: "block|blk|بلاک", lettered: true },
  { words: "sector|سیکٹر", lettered: true },
  { words: "phase", lettered: true },
  { words: "tower", lettered: true },
  { words: "chak", alone: true },
].map(({ words, inner = false, lettered = false, alone = false, also }) => ({
  inner,
  alone,
  // One way after the other: "House 5 Block B" has a Block B, not a "5 Block".
  written: [`(?:${words})(?!\\p{L})${NUMBER}`, ...(lettered ? [`(?:${words})(?!\\p{L})${LETTERS}`, String.raw`${NO_CODE}[a-z]{1,2}(?:\s?-?\s?\d{1,2})?\s*-?\s*(?:${words})(?![\p{L}\p{N}])`] : []), ...(also ? [also] : [])].map(
    (pattern) => new RegExp(String.raw`(?<![\p{L}\p{N}])${pattern}`, "giu"),
  ),
}));

// "House 5 nahi", "House 5 ki jagah", "not House 5".
const NOT_IT = /^\s*(?:(?:hai|tha|thi)\s+)?(?:nahi|nhi|nahin|galat|ghalat|wrong|ki\s+jagah|نہیں|غلط|کی\s+جگہ)(?!\p{L})/iu;
const NOT_THIS = /(?<!\p{L})(?:not|instead\s+of)\s*$/iu;

type Part = { kind: number; text: string; at: number };
function partsOf(text: string): { parts: Part[]; left: string } {
  const parts: Part[] = [];
  let left = text;
  for (const [kind, { written }] of PARTS.entries()) {
    const pattern = written.find((way) => left.search(way) >= 0);
    if (!pattern) continue;
    // As long as before, so that every part keeps its place.
    left = left.replace(pattern, (part: string, at: number) => {
      if (!NOT_IT.test(text.slice(at + part.length)) && !NOT_THIS.test(text.slice(0, at))) parts.push({ kind, text: part.trim(), at });
      return ",".repeat(part.length);
    });
  }
  return { parts: parts.sort((a, b) => a.at - b.at), left };
}

const NEXT_TO = /(?<!\p{L})(?:near|nazd\w*|opp(?:osite)?|behind|beside|next\s+to|saa?mne|pee?ch(?:e|ay)|pichay|paas|qareeb|landmark|نزد|سامنے|پیچھے|پاس|قریب)(?!\p{L})/iu;
const BEFORE_LANDMARK = /(?=(?<!\p{L})(?:near|nazd\w*|opp(?:osite)?|behind|beside|next\s+to|landmark|نزد)(?!\p{L}))/iu;
// What people write around a correction.
const AROUND_IT =
  /(?<![\p{L}\p{N}])(?:sorry|oh+|yaar|yar|jaldi|kindly|nahi|nhi|nahin|not|no|na|galat|ghalat|galti|mistake|typo|wrong|sahi|theek|thik|correct\w*|actually|asal|matlab|mean\w*|change|badal\w*|update|kar|kr|karo|kardo|krdo|dein|den|do|bhej\w*|likh\w*|tha|thi|aur|and|but|lekin|balk[ae]y?|instead|of|jagah|wala|wali|add?r+es+|area|ab|now|new|naya|نہیں|غلط|صحیح|اور|پتہ)(?![\p{L}\p{N}])/giu;
const tokens = (text: string): string[] => asciiDigits(text).toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const count = (text: string, pattern: RegExp): number => text.match(new RegExp(pattern.source, "giu"))?.length ?? 0;

const besideCity = (text: string): string => withoutCity(text, cityIn(text) ?? "");
// The names in an address: the area, a road, a landmark.
const namesIn = (left: string): string[] => tokens(withoutFillers(besideCity(left).replace(new RegExp(NEXT_TO.source, "giu"), " "))).filter((word) => /\p{L}{2}/u.test(word));

// "House 5" or "Gulberg" alone brings no parcel anywhere. "House 5 Gulberg" does, and so does "Chak 45".
export function isWhole(address: string): boolean {
  const { parts, left } = partsOf(address);
  const names = namesIn(left).length;
  const inner = parts.filter(({ kind }) => PARTS[kind]!.inner).length;
  return names > 2 || (names > 0 && (parts.length > 0 || /\d/.test(asciiDigits(left)))) || (inner > 0 && inner < parts.length) || parts.some(({ kind }) => PARTS[kind]!.alone);
}

// The address on file with what they write now: a part of it corrected, something added, or another address altogether.
// Null when nobody can tell which part they mean ("Johar Town hai", "7 hai").
export function corrected(before: string, said: string): string | null {
  const known = new Set(tokens(before));
  const written = new Set(tokens(said));
  if ([...known].every((word) => written.has(word))) return said;
  const [old, now] = [partsOf(before), partsOf(said)];
  const added = (text: string) => tokens(withoutFillers(text.replace(AROUND_IT, " "))).filter((word) => !known.has(word));
  // "House 5", and then "Street 2, Gulberg": the rest of it.
  if (!isWhole(before) && added(besideCity(now.left)).length) {
    const kept = old.parts.filter(({ kind }) => !now.parts.some((part) => part.kind === kind)).map(({ text }) => text);
    return namesIn(old.left).length ? (isWhole(said) ? said : `${said}, ${before}`) : [...kept, said].join(", ");
  }
  const beside = besideCity(now.left)
    .replace(/\d+\s+(?:nahi|nhi|nahin|galat|ghalat|wrong|ki\s+jagah|نہیں)|(?:not|instead\s+of)\s+\d+/giu, " ")
    .split(/[,،;\n]+/)
    .flatMap((part) => part.split(BEFORE_LANDMARK))
    .map((part) => part.replace(/\s+(?:hai|he|ہے)[\s.]*$/iu, "").trim())
    .filter((part) => added(part).length > 0);
  const elsewhere = beside.filter((part) => !NEXT_TO.test(part)).join(" ");
  if (elsewhere) {
    const names = added(elsewhere).filter((word) => /\p{L}/u.test(word)).length;
    const places = count(elsewhere, PLACE_WORD);
    const numbered = now.parts.length || /\d/.test(asciiDigits(elsewhere));
    return names && (now.parts.length > 1 || (names > 1 && (numbered || places > 1))) ? said : null;
  }

  let address = before;
  const front: string[] = [];
  const end: string[] = [];
  for (const [index, { kind, text }] of now.parts.entries()) {
    if (now.parts.findIndex((part) => part.kind === kind) !== index) continue;
    const same = old.parts.filter((part) => part.kind === kind);
    if (same.length > 1) return null;
    if (same.length) address = address.replace(same[0]!.text, () => text);
    else (PARTS[kind]!.inner ? front : end).push(text);
  }
  return [...front, address, ...end, ...beside].join(", ");
}

const LABEL_WORDS = /(?<!\p{L})(?:name|naa?m|phone|mobile|cell|contact|whats\s?app|number|nambar|no|address|pata|city|نام|فون|موبائل|نمبر|پتہ|ایڈریس)(?!\p{L})/giu;
// "Ali Raza, House 5, Street 2, Gulberg, Lahore, 0300 1234567" once more: nothing in it but what the order has.
export function saysKnown(text: string, { name, phone, address, city }: Pick<OrderDetails, "name" | "phone" | "address" | "city">): boolean {
  const beside = withoutMobiles(text, (written) => written === phone, "\n");
  const written = tokens(withoutFillers(beside.replace(LABEL_WORDS, " ")));
  const held = [name, address, city].map((value) => tokens(value ?? ""));
  let [part, at] = [-1, -1];
  // Word for word: a "2" is their street's only right after "street".
  const known = written.every((word, index) => {
    const goesOn = part >= 0 ? held[part]!.findIndex((its, place) => place > at && its === word && (!/\d/.test(word) || place === at + 1)) : -1;
    if (goesOn >= 0) at = goesOn;
    else [part, at] = held.flatMap((words, which) => (which !== part && words.includes(word) && (!/\d/.test(word) || words[0] === word) ? [[which, words.indexOf(word)]] : []))[0] ?? [-1, index];
    return part >= 0;
  });
  return known && (written.length > 0 || beside !== asciiDigits(text));
}

// One of these alone is no address: "flat 50% off", "shop 5 pe aa jaun", "1500 h 2 chahiye".
const SELDOM_THEIRS = /^(?:h|flat|shop|office|floor|room)(?!\p{L})/iu;
const NO_PLACE = /^\s*(?:%|percent|off|discount|rs|pkr|rupees|rupay|inch\w*|pieces?|pcs)(?!\p{L})|^\s*%/iu;
const HOME = /^(?:house|ghar|makan|gali|galli|street|mohall?ah?|mohalla|village|gaon|colony|town|society|housing|tehsil|district|zila|near|nazd|nazdeek|post|گھر|مکان|گلی|محلہ|گاؤں|کالونی|ٹاؤن|نزد)$/iu;
// "L bhej dein House 5 Street 2 Gulberg Lahore" with the address only named. One place alone stays: "Lahore mein delivery
// hai?", "aap ki shop".
export function withoutAddresses(text: string, as: string): string {
  if (!holdsDetails(text)) return text;
  const plain = asciiDigits(text);
  const codes = partsOf(plain).parts.map(({ text: written, at }) => ({ at, end: at + written.length, written, code: true })).filter(({ end }) => !NO_PLACE.test(plain.slice(end)));
  const places = [...plain.matchAll(new RegExp(PLACE_WORD.source, "giu"))]
    .map(([written], index, all) => ({ at: all[index]!.index, end: all[index]!.index + written.length, written, code: false }))
    .filter((place) => !codes.some((code) => place.at < code.end && code.at < place.end));
  type Place = (typeof codes)[number];
  const groups: Place[][] = [];
  for (const place of [...codes, ...places].sort((a, b) => a.at - b.at)) {
    const between = groups.length ? plain.slice(groups.at(-1)!.at(-1)!.end, place.at) : "?";
    if (/[?؟!]/.test(between) || tokens(between).length > 4) groups.push([place]);
    else groups.at(-1)!.push(place);
  }
  let left = plain;
  for (const group of groups.reverse()) {
    const { end } = group.at(-1)!;
    // "… Gulberg Lahore": as far as the city goes.
    const after = [...plain.slice(end).matchAll(/[\p{L}\p{M}]+/gu)].slice(0, 5).map(([word], index, all) => all[index]!.index + word.length);
    const upTo = after.filter((stop, index) => {
      const said = plain.slice(end, end + stop);
      return !/[?؟!]/.test(said) && cityIn(said) !== undefined && (index === 0 || cityIn(plain.slice(end, end + after[index - 1]!)) !== cityIn(said));
    });
    const strong = group.some(({ code, written }) => code && !SELDOM_THEIRS.test(written));
    const homes = group.filter(({ written }) => HOME.test(written)).length;
    if (strong || (group.length > 1 && group.some(({ code }) => code)) || (homes > 1 && (upTo.length > 0 || cityIn(plain.slice(group[0]!.at, end)) !== undefined))) left = left.slice(0, group[0]!.at) + as + left.slice(end + (upTo[0] ?? 0));
  }
  return left;
}

// What they tell now, on top of what was known. `unclear`: a part of an address that nobody can place.
export function onTopOf(before: Pick<OrderDetails, "address" | "city">, told: Told): { told: Told; unclear: boolean } {
  const was = before.address;
  if (!was) return { told, unclear: false };
  const { address: said, ...others } = told;
  const now = said === undefined ? was : corrected(was, said);
  const whole = now === said;
  const city = told.city ?? (whole ? cityIn(said!) : undefined);
  const moves = !whole && city !== undefined && before.city !== null && city !== before.city;
  // The address may name the city they no longer mean.
  const left = moves ? withoutCity(now ?? was, before.city!) : (now ?? was);
  const address = left === (now ?? was) ? left : `${left}, ${city}`;
  return { told: toldOnly({ ...others, city, address: address === was ? undefined : address }), unclear: now === null };
}
