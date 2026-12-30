import { readChest, withoutChest } from "../agent/fit";
import { asciiDigits } from "../catalog/codes";
import { categoryOf, tokenize } from "../catalog/vocabulary";
import { normalizePhone } from "../lib/phone";
import { cityIn, cityMeant, withoutCity } from "./cities";
import { cleanText, type Missing } from "./order";

// The name, phone number and address in a customer's message, read without the AI. `sure` when every part of it has its
// place, so nobody else needs to read it.

export type Told = { name?: string; phone?: string; address?: string; city?: string; note?: string };
// Without the fields they left out: those say nothing about what was told before.
export const toldOnly = (told: Told): Told => Object.fromEntries(Object.entries(told).filter(([, value]) => value));

// The limits of the orders table.
export const MAX_NAME = 120;
const MIN_ADDRESS = 5;
export const MAX_ADDRESS = 400;
export const MAX_CITY = 80;

const MOBILE = /(?<![\d+])(?:\+|00)?(?:92|0)?[\s().-]{0,2}3(?:[\s().-]{0,2}\d){9}(?!\d)/g;
export const mobilesIn = (text: string): string[] => [...asciiDigits(text).matchAll(MOBILE)].flatMap(([number]) => normalizePhone(number) ?? []);
// The text without some of its mobile numbers. `drop` gets each with what stands before it. `as`: what is left of it.
export const withoutMobiles = (text: string, drop: (phone: string, before: string) => boolean, as = " "): string =>
  asciiDigits(text).replace(MOBILE, (written: string, at: number, whole: string) => {
    const phone = normalizePhone(written);
    return phone && drop(phone, whole.slice(0, at)) ? as : written;
  });

const isOnlyCity = (text: string): boolean => {
  const city = cityIn(text);
  return city !== undefined && !/[\p{L}\p{N}]/u.test(withoutFillers(withoutCity(text, city)));
};

// Somebody else's name or number, and what no parcel needs: "Father name: …", "Email: …".
const NOT_THEIRS = String.raw`(?:father|husband|wife|mother|walid|shohar|sender|account|user|last|family|sur)(?:['’]?s)?`;
const LINE_START = String.raw`^[\s•*\-–.\d)(]*(?:(?:my|mera|meri)\s+)?`;
const ASIDE_LINE = new RegExp(String.raw`${LINE_START}(?:e-?mail|cnic|id\s*card|age|gender|${NOT_THEIRS}\s*(?:name|naa?m|(?:phone|mobile|contact)?\s*(?:number|no)?))\s*(?:no\.?|number)?\s*[:=–-]`, "iu");
// What they order, filled in below their address: "Quantity: 2", "Cash on delivery".
const WISH_LINE = new RegExp(
  String.raw`${LINE_START}(?:(?:sizes?|colou?rs?|rang|quantity|qty|tadad|pieces?|pcs|items?|products?|articles?|code|sku|order|price|qeemat|rate|total|amount|payment(?:\s+(?:method|mode|type))?|chest|waist|height|weight|سائز|رنگ|تعداد|آرڈر|قیمت|ادائیگی)\s*(?:no\.?|number)?\s*[:=–-]|(?:quantity|qty)\s*\d|sizes?\s+(?:xx?s|s|m|l|x{1,3}l|\d{2})\s*$|(?:cash\s+on\s+del\w*|c\.?o\.?d\.?)(?![\p{L}\p{N}]))`,
  "iu",
);
// Nothing a parcel needs.
const NEEDLESS_LINE = /^[\s•*\-–.\d)(]*(?:province|state|country|(?:postal|post|zip|area)\s*code|zip)\s*[:=–-]/iu;
// "Address change kar dein: House 7 …" is House 7.
const CHANGED_TO =
  /^(?=[^\n:]{0,40}?(?:change|badal|updat|edit|tabdeel|correct|likh|تبدیل|بدل|لکھ))(?:(?:ko|ye|yeh|is|ab|now|to|mera|change\w*|badal\w*|updat\w*|edit|tabdeel|correct\w*|kar\w*|kr\w*|ke|dein|den|dain|do|de|dijiye|dijiyega|hai|hain|ho|ga?ya|please|plz|likh\w*|lein|lo|تبدیل|بدل\S*|کر|دیں|دو|لکھ)(?![\p{L}\p{N}])[\s:,،=–.-]*)+/iu;
// What was written as an address, when it is one. A part of it is kept, and the rest asked for (address.ts isWhole).
const ONLY_HOME = /(?<!\p{L})(?:ghar|house|home|makan|flat|address|pata|گھر|مکان|پتہ)(?!\p{L})/giu;
export function asAddress(text: string): string | undefined {
  const written = text
    .split(/[\n,،]+/)
    .map((part) => part.trim())
    .filter((part) => part && ![ASIDE_LINE, WISH_LINE, NEEDLESS_LINE].some((other) => other.test(part)));
  const address = cleanText((written.length === text.split(/[\n,،]+/).filter((part) => part.trim()).length ? text : written.join(", ")).replace(/[,.\s،۔]+$/, ""), MAX_ADDRESS);
  return address && address.length >= MIN_ADDRESS && /\p{L}/u.test(address) && !isOnlyCity(address) && /[\p{L}\p{N}]/u.test(withoutFillers(address.replace(ONLY_HOME, " "))) ? address : undefined;
}

const FILLERS = /(?<![\p{L}\p{N}])(?:ji|jee|g|yes|haan|han|ok|okay|sir|bhai|please|plz|pls|hai|he|h|hain|is|it'?s|its|my|mera|meri|mere|ka|ki|ke|se|mein|main|me|from|in|the|ye|yeh|hum|sheher|shehr|city|جی|ہاں|ہے|میرا|میری|میں|سے|شہر)(?![\p{L}\p{N}])/giu;
export const withoutFillers = (text: string): string => text.replace(FILLERS, " ");

export const PLACE_WORD =
  /(?<![\p{L}])(?:house|ghar|makan|flat|apartment|appartment|apt|street|str|st|gali|galli|block|blk|road|rd|sector|phase|town|colony|mohall?ah?|mohalla|village|gaon|near|nazd|nazdeek|opposite|plaza|shop|office|floor|chowk|bazaa?r|market|tehsil|district|zila|dha|society|scheme|housing|cantt|chak|post|plot|lane|avenue|park|garden|gate|masjid|mosque|school|college|hospital|university|hostel|stop|bypass|highway|building|tower|گھر|مکان|گلی|محلہ|روڈ|سڑک|بلاک|نزد|کالونی|ٹاؤن|گاؤں|سیکٹر|فلیٹ|چوک|بازار)(?![\p{L}])|#\s*\d/iu;

// Words no name is made of: what people write instead of an answer.
const NO_NAME =
  /(?<![\p{L}])(?:ok|okay|yes|no|haan|han|ji|jee|nahi|nhi|theek|thik|acha|shukriya|thanks|thank|hello|hi|salam|assalam|order|cancel|payment|paisa|paise|cash|cod|delivery|deliver|size|small|medium|large|price|qeemat|chahiye|kar|karo|kardo|karein|krdo|dein|do|bhej\w*|dikha\w*|hai|hain|kya|kia|kab|kitn\w*|kahan|kaise|kese|when|how|what|where|why|which|who|can|you|please|send|address|pata|phone|number|same|wala|wali|abhi|baad|later|wait|ruk\w*|x{0,3}[sl]|m|ہے|ہیں|کیا|کب|کتن\S*|جی|ہاں|نہیں|آرڈر|سائز|شکریہ|ٹھیک)(?![\p{L}])/iu;
const LETTERS_ONLY = /^[\p{L}\p{M}][\p{L}\p{M}.' ]{1,39}$/u;
function looksLikeName(text: string): boolean {
  const words = text.trim().split(/\s+/);
  return LETTERS_ONLY.test(text.trim()) && words.length <= 4 && !NO_NAME.test(text) && !PLACE_WORD.test(text) && !cityIn(text) && !tokenize(text).some((token) => categoryOf(token));
}

const POLITE = String.raw`(?:(?:my|mera|meri|full|complete|mukammal|pura|poora|delivery|shipping|home|new|naya|correct|sahi|updated|exact|current|receiver'?s?|customer|first|میرا|مکمل|نیا)\s+)*`;
const LABELS: { field: "name" | "phone" | "address" | "city"; word: string }[] = [
  { field: "name", word: "name|naa?m|نام" },
  { field: "phone", word: String.raw`(?:phone|mobile|cell|contact|whats\s?app|ph|mob)(?:\s*(?:no|num|number|nambar))?|(?:number|nambar|nmbr|num)|فون(?:\s*نمبر)?|نمبر|موبائل(?:\s*نمبر)?` },
  { field: "address", word: String.raw`add?r+es+|pa+ta(?!\s+(?:nahi|nhi|nahin|hai|he|chal|kar|kr))|پتہ(?!\s*نہیں)|ایڈریس` },
  { field: "city", word: "city|she?he?r|شہر" },
];
// "Name: Ali Raza", "address - House 5", "2) naam Ali", "mera naam Ali Raza hai".
const LABELLED = LABELS.map(({ field, word }) => ({ field, pattern: new RegExp(String.raw`^[\s•*\-–.\d)(]*${POLITE}(?:${word})(?![\p{L}\p{N}])\s*(?:is\b|hai\b|ye\s+hai\b)?\s*\.?\s*([:=–-])?\s*(.*)$`, "iu") }));
// "Ali Raza hai aur".
const ENDING = /(?:\s+(?:hai|he|hy|ہے))?(?:\s+(?:aur|and|اور))?[\s.,!۔،]*$/iu;

const ABOUT_IT = /(?<!\p{L})(?:change\w*|badal\w*|tabdeel|update|edit|correct\w*|galat|ghalat|wrong|sahi|new|naya|nayi|dusra|doosra|another|different|wohi|wahi|purana|old|karna|karni|krna|likh\w*|bata\w*|غلط|تبدیل|بدل\S*|نیا)(?!\p{L})/iu;

const AS_BEFORE = /(?<!\p{L})(?:same|before|previous|wohi|wahi|purana|pehl\w*|upar|above|پہلے|وہی)(?!\p{L})/iu;
const isNoAddress = (text: string): boolean => !/\d/.test(text) && !PLACE_WORD.test(text) && !cityIn(text) && (NO_NAME.test(text) || ABOUT_IT.test(text));

// "House no: 5", "Area: Gulberg": an address in parts.
const ADDRESS_PART =
  /^[\s•*\-–.\d)(]*((?:house|makan|ghar|flat|apartment|street|gali|galli|area|mohall?ah?|block|sector|phase|colony|town|village|gaon|near(?:est|by)?(?:\s+(?:place|landmark|point))?|landmark|famous\s+place|tehsil|district|zila|post\s*office|plot|floor|building|road|society|union\s*council|گھر|مکان|گلی|علاقہ|محلہ|بلاک|سیکٹر|نزد|تحصیل|ضلع)(?:\s*(?:no|num|number|nambar|name|نمبر))?)\.?\s*[:=]\s*(.+)$/iu;

type Label = { field: "name" | "phone" | "address" | "city"; value: string };
// Without a colon the word may only be part of the text: "number 2 wali", "City Housing Scheme", "mobile market".
function labelled(line: string): Label | null {
  for (const { field, pattern } of LABELLED) {
    const match = line.match(pattern);
    if (!match) continue;
    const value = match[2]!.replace(MOBILE, " ").trim().replace(ENDING, "");
    // "Address change karna hai", "address: same".
    if (field === "address" && value && isNoAddress(value)) continue;
    if (field === "address" && CHANGED_TO.test(value)) return { field, value: value.replace(CHANGED_TO, "") };
    if (match[1]) return { field, value };
    if (field === "phone" ? mobilesIn(line).length > 0 : field === "name" ? looksLikeName(value) : field === "city" ? Boolean(value) && !PLACE_WORD.test(value) && !/\d/.test(value) : Boolean(value)) return { field, value };
  }
  return null;
}

// Where the next label starts within a line: "name Ali Raza address House 5 Street 2 phone 0300…".
const NEXT_LABEL = new RegExp(
  [
    String.raw`[,،;|]\s*(?=[^\n,،;|:=]{0,30}[:=])`,
    String.raw`(?<=\S)(?<!(?<!\p{L})(?:${NOT_THEIRS}|receiver'?s?|customer|first))\s+(?=(?:name|naa?m|phone|mobile|contact|whats\s?app|add?r+es+|city|quantity|qty|نام|فون|پتہ|شہر)(?![\p{L}\p{N}]))`,
    // "Naam Ali Raza pata House 5 … number 0300…".
    String.raw`(?<=\S)(?<!(?<!\p{L})(?:${NOT_THEIRS}|phone|mobile|contact|whats\s?app))\s+(?=pa+ta\s+(?:house|ghar|makan|flat|street|gali|block|plot|shop|near|nazd|village|\d)|(?:number|nambar|nmbr|no)[\s:.-]*(?:\+?92|0)\s?-?3\d{2})`,
  ].join("|"),
  "giu",
);
export const ASKS = /[?؟]|(?<![\p{L}])(?:kab|kitn\w*|kahan|kaise|kese|kyun?|kaun\w*|kya|kia|when|how|what|where|why|which|کب|کتن\S*|کہاں|کیسے|کیا|کون)(?![\p{L}])/iu;

// Words of an order or a question: the message doesn't only say whose parcel it is and where it goes.
const WANTED = /(?<![\p{L}\p{N}])(?:order\w*|chah\w+|chaiye|buy|book|len[ai]|final|confirm|sizes?|small|medium|large|pieces?|pcs|quantity|qty|tadad|colou?rs?|rang|payment|cash|cod|آرڈر|چاہی\S*|سائز|لین[اےی]|رنگ|تعداد)(?![\p{L}\p{N}])/iu;
export const wantsSomething = (text: string): boolean => ASKS.test(text) || WANTED.test(text) || tokenize(text).some((token) => categoryOf(token));

// "Ali Raza, House 5 Street 2 Lahore. Delivery kab tak?": where it goes, and what else they wrote. Null when that can't
// be told apart by the rules.
export function apartFromDetails(text: string): { details: string; rest: string } | null {
  const parts = (asciiDigits(text).match(/[^.!?؟۔\n,،]+[.!?؟۔\n,،]*\s*/gu) ?? []).map((part) => ({ part, other: !ASIDE_LINE.test(part) && (WISH_LINE.test(part) || (wantsSomething(part) && !PLACE_WORD.test(part))) }));
  const joined = (other: boolean) => parts.filter((one) => one.other === other).map(({ part }) => part).join("").trim();
  const [details, rest] = [joined(false), joined(true)];
  const placed = ({ part, other }: (typeof parts)[number]) => {
    const said = part.replace(/[.!\s,،۔]+$/u, "").trim();
    return other || ASIDE_LINE.test(said) || /\d/.test(said) || PLACE_WORD.test(said) || cityIn(said) !== undefined || looksLikeName(said) || labelled(said) !== null || !/[\p{L}\p{N}]/u.test(withoutFillers(said));
  };
  return rest && holdsDetails(details) && !wantsSomething(details) && parts.every(placed) ? { details, rest } : null;
}

// Does the message say where a parcel goes, or whose it is? Not "Lahore mein delivery hai?", which only asks.
export function holdsDetails(text: string): boolean {
  const plain = asciiDigits(text);
  if (mobilesIn(plain).length || plain.split("\n").some((line) => LABELLED.some(({ pattern }) => line.match(pattern)?.[1]))) return true;
  if (!PLACE_WORD.test(plain)) return false;
  const city = cityIn(plain) !== undefined;
  return /\d/.test(plain) ? city || !ASKS.test(plain) : city && !ASKS.test(plain);
}

// "Block L", "M Block", "House 34": no size anyone wears.
const CODE = String.raw`(?:(?:no\.?|num(?:ber)?|nambar)\s*)?[:#.-]?\s*(?:\d{1,4}\s?-?\s?[a-z]?|[a-z]{1,3}\s?-?\s?\d{0,4})(?:\s?/\s?\w{1,4})?`;
const ADDRESS_CODES = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:house|makan|flat|apartment|appartment|apt|street|gali|galli|block|blk|sector|phase|plot|lane|floor|room|tower|chak|گلی|مکان|بلاک|فلیٹ|سیکٹر)\s*${CODE}(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])[a-z]{1,2}\s?-?\s?\d{0,2}\s+(?:block|sector|market|commercial)(?![\p{L}\p{N}])`,
  "giu",
);
// Everything else keeps its place.
export const withoutAddressCodes = (text: string): string => text.replace(ADDRESS_CODES, (code) => " ".repeat(code.length));

// Their chest among the details, and the message without it: "chest 42", or "42" on a line of its own once we asked for
// it. "House 42" and "42, Street 5" are part of an address.
const ONLY_INCHES = /^[\s•*\-–.)]*\d{2,3}(?:\.\d+)?\s*(in|inch|inches|cm|"|”|″|انچ)?[\s.!]*$/iu;
export function splitChest(text: string, asked: boolean): { chest?: number; text: string } {
  let chest: number | undefined;
  const lines = asciiDigits(text).split(/\r?\n/).map((line) => {
    const parts = line.split(/[,،]/);
    const left = parts.flatMap((part) => {
      const alone = asked ? part.match(ONLY_INCHES) : null;
      const said = readChest(part, alone !== null && (parts.length === 1 || Boolean(alone[1])));
      if (said === undefined) return [part];
      chest = said;
      const beside = withoutChest(part);
      return alone || !/[\p{L}\p{N}]/u.test(withoutFillers(beside)) ? [] : [beside];
    });
    return left.length === parts.length ? line : left.join(",");
  });
  return chest === undefined ? { text } : { chest, text: lines.map((line) => line.trim()).filter(Boolean).join("\n") };
}

// `labelled`: they wrote what is what ("Name: …"), so the parts are right even where not all of the message was read.
export function readDetails(text: string, asked: readonly Missing[] = []): { told: Told; sure: boolean; labelled: boolean } {
  const plain = asciiDigits(text).replace(/\r\n?/g, "\n").replace(/[*_~]/g, "");
  const told: Told = {};
  const lines = plain.split("\n").flatMap((line) => line.split(NEXT_LABEL)).map((line) => line.trim()).filter(Boolean);
  // Their own number, not their father's.
  const [phone] = [...lines.filter((line) => !ASIDE_LINE.test(line)), plain].flatMap(mobilesIn);
  if (phone) told.phone = phone;
  const city = cityMeant(plain);

  let open: Label["field"] | null = null;
  let named = 0;
  // Something stands where only the AI can tell what it is: a wish, a question, another piece.
  let doubt = ASKS.test(plain);
  for (const line of lines) {
    if (NEEDLESS_LINE.test(line)) continue;
    if (ASIDE_LINE.test(line) || WISH_LINE.test(line)) {
      doubt ||= !ASIDE_LINE.test(line);
      open = null;
      continue;
    }
    const label = labelled(line);
    if (label) {
      named++;
      open = label.field;
      if (label.field === "phone" ? mobilesIn(line).length === 0 : label.field === "name" && label.value !== "" && (told.name !== undefined || !looksLikeName(label.value))) doubt = true;
      // The first name is whose parcel it is. "Name: same as before" is none.
      if (label.field !== "phone" && label.value && !(label.field === "name" && (told.name || AS_BEFORE.test(label.value)))) told[label.field] = label.value;
      continue;
    }
    const part = line.match(ADDRESS_PART);
    if (part) {
      named++;
      open = "address";
      told.address = [told.address, `${part[1]} ${part[2]}`].filter(Boolean).join(", ");
      continue;
    }
    if (!/[\p{L}\p{N}]/u.test(withoutFillers(line.replace(MOBILE, " ")))) continue;
    // "Address baad mein bata dun ga".
    if (open === "address" && isNoAddress(line)) {
      doubt = true;
      continue;
    }
    // A value goes on below its label.
    if (open === "address" && told.address) {
      doubt ||= !PLACE_WORD.test(line) && !cityIn(line) && !/\d/.test(line);
      told.address = `${told.address}, ${line}`;
    } else if (open && open !== "phone" && !told[open]) told[open] = line;
    else doubt = true;
  }

  if (!named) {
    // Nothing is labelled: the parts one after the other, "Ali Raza, House 5 Street 2 Gulberg, Lahore, 0300…".
    const parts = plain.replace(MOBILE, "\n").split(/[\n,،]+/).map((part) => part.trim()).filter((part) => /[\p{L}\p{N}]/u.test(part));
    const nameAt = asked.includes("name") ? parts.findIndex((part) => looksLikeName(part)) : -1;
    if (nameAt === 0 || nameAt === parts.length - 1) told.name = parts[nameAt];
    const rest = parts.filter((part) => part !== told.name);
    const isPlace = (part: string) => PLACE_WORD.test(part) || cityIn(part) !== undefined || /\d/.test(part);
    let last = rest.findLastIndex(isPlace);
    // "House 5 Street 2, Gulberg": the area's name has no word of its own.
    while (last >= 0 && rest[last + 1] !== undefined && looksLikeName(rest[last + 1]!)) last++;
    if (rest.some((part) => PLACE_WORD.test(part)) && !/[?؟]/.test(plain)) told.address = rest.slice(rest.findIndex(isPlace), last + 1).join(", ");
  }

  if (!told.city && city) told.city = city;
  const clean: Told = {};
  if (told.name) clean.name = cleanText(told.name.replace(/[,.،]+$/, ""), MAX_NAME) ?? undefined;
  if (told.phone) clean.phone = told.phone;
  if (told.address) clean.address = asAddress(told.address);
  if (told.city) clean.city = cleanText(told.city.replace(/[,.،]+$/, ""), MAX_CITY) ?? undefined;
  const beside = plain.replace(MOBILE, " ");
  const allPlaced = named > 0 ? !doubt : !/[\p{L}\p{N}]/u.test(withoutFillers(beside)) || isOnlyCity(beside);
  return { told: toldOnly(clean), sure: allPlaced && Object.values(clean).some(Boolean), labelled: named > 0 };
}
