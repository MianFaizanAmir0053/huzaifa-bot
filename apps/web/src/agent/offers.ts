import type { Language } from "@huzaifa/contracts";
import { asciiDigits } from "../catalog/codes";
import type { CatalogItem } from "../catalog/search";
import { productLabel } from "../catalog/styles";
import { categoryOf, colorOf, tokenize } from "../catalog/vocabulary";
import { only } from "../orders/read";
import { wholeWords } from "../orders/words";
import type { SizePicker } from "../storefront/sizes";
import { formatPrice } from "./compose";
import { followUpIn } from "./follow-ups";
import { productsInBotText, type StoredMessage } from "./memory";
import { ALL_OF_THEM, inPlace, onlyNumbers, pricedAt } from "./places";
import { GOES_WITH, listOf, type Suggestion } from "./suggestions";

// Once the team has an order request (order-request.ts): one more thing to buy, as a good salesperson would bring it up,
// and what the customer makes of it. Built and read by code: a piece they take goes straight into the same request.

type Lines = Record<Language, string>;

const ADDS_IT: Lines = {
  en: "Like one? Write its name here and it goes into the same order request.",
  roman_ur: "Pasand aaye to naam likh dein, isi order request mein add ho jayega.",
  ur: "پسند آئے تو نام لکھ دیں، اسی آرڈر ریکویسٹ میں شامل ہو جائے گا۔",
};
const FOR_SIBLING: Record<Language, (age: number) => string> = {
  en: (age) => `Want the same one for the ${age}-year-old too? Just write "${age} years too".`,
  roman_ur: (age) => `${age} saal wale bachay ke liye bhi yehi chahiye to bas "${age} saal bhi" likh dein.`,
  ur: (age) => `${age} سال والے بچے کے لیے بھی یہی چاہیے تو بس "${age} سال بھی" لکھ دیں۔`,
};
const SIBLING = /^(?:Want the same one for the (\d+)-year-old|(\d+) saal wale bachay ke liye bhi yehi|(\d+) سال والے بچے کے لیے بھی یہی)/mu;
const DELIVERS_FREE: Record<Language, (missing: string) => string> = {
  en: (missing) => `Add ${missing} more and delivery is free.`,
  roman_ur: (missing) => `${missing} ka kuch aur lein to delivery free hai.`,
  ur: (missing) => `${missing} کا کچھ اور لیں تو ڈیلیوری مفت ہے۔`,
};

// `siblingAge`: another child they shop for, whom the same piece may fit. `toFreeDelivery`: what is missing to it.
export function orderOffer(input: { language: Language; items: readonly CatalogItem[]; siblingAge?: number; toFreeDelivery?: number; siteUrl?: string }): Suggestion | null {
  const { language, items, siblingAge, toFreeDelivery } = input;
  if (!items.length && siblingAge === undefined) return null;
  const parts = [
    items.length ? [GOES_WITH[language], ...listOf(items, input.siteUrl)].join("\n") : "",
    siblingAge === undefined ? "" : FOR_SIBLING[language](siblingAge),
    items.length ? [ADDS_IT[language], toFreeDelivery ? DELIVERS_FREE[language](formatPrice(toFreeDelivery)) : ""].filter(Boolean).join("\n") : "",
  ];
  return { text: parts.filter(Boolean).join("\n\n"), productIds: items.map(({ id }) => id) };
}

// ---- What they make of it.

// As the lists below read it: "6saal", "I’ll", "۶ سال", "pehle wala".
const readable = (words: string): string =>
  asciiDigits(words).replace(/[‘’`]/g, "'").replace(/\bi'll\b/giu, "i will").replace(/(\d)(?=sa+l|yea?rs?|yrs?|سال)/giu, "$1 ").replace(/\bpehle(?=\s+wal)/giu, "pehla");
const ASKS = /[?؟]/;

// Whole messages only: "nahi bas", "bas itna hi", "aur kuch nahi", "no thanks, that's all".
const ENOUGH = wholeWords(
  String.raw`bas|itna|itni|nah?i+n?|nai|nhi|ni|no|nope|nothing|enough|that'?s\s+(?:all|it)|kaa?fi|sirf\s+y[ae]h?i|بس|نہیں|کافی|اتنا`,
);
const ONLY_ENOUGH = only(
  String.raw`${ENOUGH.source}|abhi|filhal|itna|itne|hi|he|hai|h|aur|or|kuch|koi|cheez|chah?i?ye|chaiye|chahye|yehi|yahi|ye|yeh|sirf|only|just|this|one|it|else|more|for\s+now|right\s+now|thanks?|thank\s+you|thx|shukriy?a|jazak\w*|allah|khair|ok|okay|theek|thik|acha|achha|accha|ji|jee|bhai|sir|please|plz|dein|den|do|kar|rehn[ey]|final|zaroo?rat|zarurat|need|اور|کچھ|کوئی|چاہی?[ےئ]ے?|ضرورت|یہی|ہی|ہے|ابھی|شکریہ|جی|ٹھیک|صرف`,
);
const NAMES_THE_ORDER = wholeWords(String.raw`orders?|cancel\w*|cancle\w*|parcel|آرڈر|کینسل|پارسل`);
export function saysEnough(message: string): boolean {
  const words = readable(message);
  return ENOUGH.test(words) && ONLY_ENOUGH.test(words) && !NAMES_THE_ORDER.test(words) && !ASKS.test(words);
}
// A no somewhere in it, and not to the order: reason enough to offer nothing more.
const saysNo = (words: string): boolean => saysEnough(words) || (followUpIn(words) === "no" && !NAMES_THE_ORDER.test(words));
const ONLY_NO = only(
  String.raw`${ENOUGH.source}|chah\w+|chaiy?e\w*|pasand|a+y[aei]|len[aei]|(?:rehn[ey]|rhn[ey]|chh?o[rd]+)\s*(?:do|de|dein|den|dain|dijiye)|don'?t|do\s+not|not|want|need|like|interested|i|am|i'?m|it|them|this|that|these|those|any|dono+n?|both|of|ye|yeh|wo|woh|koi|kuch|bhi|ab|abhi|filhal|mujhe|mujhy|ji|jee|bhai|sir|yaar|ok|okay|sorry|maa?zrat|thanks?|thank\s+you|shukriy?a|hai|he|h|چاہی?[ےئ]ے?|پسند|آ(?:یا|ئی|ئے)|(?:رہنے|چھوڑ)\s*(?:دیں|دو)|یہ|وہ|دونوں|مجھے|جی|شکریہ|ابھی|کچھ|بھی|لین[ایے]|ہے`,
);
const NO_WORD = wholeWords(String.raw`nah?i+n?|nai|nhi|ni|not?|don'?t|نہیں`);
// A no to what was offered on top, and nothing besides: "L nahi chahiye, XL kar dein" and "aur kuch nahi hai?" want
// something. `offered`: "jeans nahi chahiye" names it. `ordered`, when they have ordered: a no to any other kind of piece
// is one to us, "hoodie nahi chahiye" to the piece they ordered is not.
export function turnsDown(message: string, offered: readonly CatalogItem[] = [], ordered?: readonly CatalogItem[]): boolean {
  const words = readable(message);
  if (saysEnough(words)) return true;
  if (!saysNo(words) || ASKS.test(words)) return false;
  const at = words.search(NO_WORD);
  return ONLY_NO.test(words) || (at > 0 && ONLY_NO.test(`${besides(words.slice(0, at), offered, ordered)} ${words.slice(at)}`));
}

const isNameOf = (piece: CatalogItem, word: string): boolean => {
  const own = tokenize(`${piece.name} ${piece.category} ${piece.color ?? ""}`);
  return own.includes(word) || [categoryOf, colorOf].some((concept) => concept(word) && own.some((one) => concept(one) === concept(word)));
};
// What is said besides the names of some pieces, and of any other kind than those ordered.
function besides(words: string, pieces: readonly CatalogItem[], ordered?: readonly CatalogItem[]): string {
  const isName = (word: string) => (pieces.some((piece) => isNameOf(piece, word)) || (ordered !== undefined && Boolean(categoryOf(word)))) && !ordered?.some((piece) => isNameOf(piece, word));
  return words.split(/\s+/).filter((word) => !tokenize(word).length || !tokenize(word).every(isName)).join(" ");
}

// "Soch ke batata hun", "ghar mein pooch kar batati hun", "let me think about it": they come back by themselves.
const WILL = String.raw`(?:(?:ba?t[ae]|dekh|le|(?:(?:order|confirm|final|decide|msg|message|contact|call)\s+)?ka?r)\s?(?:t[aei]|d?[ou]+n|d?[ou]+ng[aei]|l[ou]+n|l[ou]+ng[aei]|e(?:i?n|y)\s?ge)|l[ou]+ng[aei])`;
const KE = String.raw`\s*(?:ka?r\s+)?(?:ke|kar|kr|k)?\s*`;
const LATER = new RegExp(
  [
    String.raw`(?<![\p{L}\p{N}])(?:${[
      String.raw`soch${KE}${WILL}|soch(?:t[aei]|\s+rah[aei]|n[ae]\s+d(?:o|ein|en)|\s*l[ou]+n)`,
      String.raw`(?:pooch|puch|poch|mashwar[ae](?:\s+kar)?|dekh|check)${KE}${WILL}`,
      String.raw`(?:baa?d\s+(?:mein|me|main|mai)|kal|parson|sha?a?m\s+(?:ko|tak)|phir|tho[rd]i\s+der\s+(?:mein|tak|baad))\s+(?:tak\s+|ko\s+)?${WILL}`,
      String.raw`let\s+me\s+(?:think|ask(?!\s+(?:one|something|you|u|a|about|this)\b)|check\s+with)|(?:i'?ll|i\s+will|will)\s+(?:think|let\s+you\s+know|tell\s+you|get\s+back)|(?:maybe|order|buy|decide)\s+later`,
      String.raw`(?:sirf|just|only)\s+(?:dekh\s+rah[aei]|looking(?!\s+for)|browsing)`,
    ].join("|")})(?![\p{L}\p{N}])`,
    String.raw`^\W*(?:(?:abhi\s+)?nah?i+n?\W+)?baa?d\s+(?:mein|me|main|mai)\W*$`,
    // Not "پوچھ کر بتا دیں": that is for us to do.
    String.raw`(?:(?:سوچ|پوچھ)\s*(?:کر|کے)|کل(?:\s*تک)?|بعد\s*میں)\s*بتا(?:ت|ؤ|ئ|\s*دوں)|بعد\s*میں\s*(?:دیکھ|لے)`,
  ].join("|"),
  "iu",
);
// "Soch ke batata hun, price kya hai" wants an answer first.
const ASKS_BESIDES = wholeWords(String.raw`kya|kia|kitn\w*|kaun\w*|kons\w*|kab|kahan|kais[aei]|how|what|when|which|where|price|rate|کیا|کتن\S*|کون|کب|کہاں|کیس\S*`);
export const comesBackLater = (words: string): boolean => LATER.test(words) && !ASKS.test(words) && !ASKS_BESIDES.test(words) && words.trim().split(/\s+/).length <= 12;

const TAKE_YOUR_TIME: Lines = {
  en: "Of course, take your time 😊 Just write here when you've decided.",
  roman_ur: "Ji bilkul, aaram se dekh lein 😊 Jab decide kar lein to yahin likh dein.",
  ur: "جی بالکل، آرام سے دیکھ لیں 😊 جب فیصلہ کر لیں تو یہیں لکھ دیں۔",
};
export const takeYourTime = (language: Language): string => TAKE_YOUR_TIME[language];
// "Ok shukriya", once the team has it.
const ONLY_THANKS = only(
  String.raw`ok|okay|okk|theek|thik|hai|he|h|acha|achha|accha|shukriy?a|thanks?|thank\s+you|thank|you|u|so|much|very|bohat|bahut|jazak\w*|allah|khair|ji|jee|bhai|sir|great|good|nice|done|perfect|ho\s+gaya|شکریہ|بہت|ٹھیک|ہے|جی|اچھا|جزاک|اللہ|خیر`,
);
export const onlyThanks = (words: string): boolean => ONLY_THANKS.test(words) && /\p{L}/u.test(words);
const WELCOME: Lines = {
  en: "Thank you 😊 We'll write here as soon as it's confirmed.",
  roman_ur: "Shukriya 😊 Confirm hote hi isi chat mein bata denge.",
  ur: "شکریہ 😊 کنفرم ہوتے ہی اسی چیٹ میں بتا دیں گے۔",
};
export const thanksToo = (language: Language): string => WELCOME[language];
export const ALL_RIGHT: Lines = { en: "All right 👍", roman_ur: "Theek hai 👍", ur: "ٹھیک ہے 👍" };

// ---- What they take of it.

const WHICH_ONE: Lines = { en: "Sure 😊 Which one shall I add? Just write its name.", roman_ur: "Ji zaroor 😊 Kaunsa add karun? Bas naam likh dein.", ur: "جی ضرور 😊 کون سا شامل کروں؟ بس نام لکھ دیں۔" };
const THIS_ONE: Lines = { en: "Shall I add this one too?", roman_ur: "Ye bhi add kar dun?", ur: "یہ بھی شامل کر دوں؟" };

const holds = (text: string, lines: Lines): boolean => Object.values(lines).some((line) => text.includes(line));
export const asksWhichOne = (text: string): boolean => holds(text, WHICH_ONE);
const isOffer = (text: string): boolean => SIBLING.test(text) || [ADDS_IT, WHICH_ONE, THIS_ONE].some((lines) => holds(text, lines));
// Twice in a chat at most, and never again after a no.
export function mayOffer(rows: readonly StoredMessage[]): boolean {
  const made = rows.flatMap(({ direction, text }, index) => (direction === "outbound" && text && !asksWhichOne(text) && (SIBLING.test(text) || holds(text, ADDS_IT)) ? [index] : []));
  return made.length < 2 && !(made.length && rows.slice(made[0]! + 1).some((row) => row.direction === "inbound" && saysNo(readable(row.text ?? ""))));
}

// `asked`: our last words were "shall I add it?", so a plain yes takes it.
export type Offer = { pieces: CatalogItem[]; sibling?: { age: number; piece: CatalogItem }; asked: boolean };

// What we offered last. An answer in between that shows and names no piece ("COD available hai") changes no subject.
// `replies`: the latest first. `ordered`: what the team has of them, the newest first.
export function offerIn(replies: readonly (readonly Pick<StoredMessage, "text">[])[], catalog: readonly CatalogItem[], ordered: readonly CatalogItem[], isForKids: (item: CatalogItem) => boolean): Offer | null {
  const itemsIn = (text: string) => productsInBotText(text, catalog).flatMap((id) => catalog.find((item) => item.id === id) ?? []);
  for (const reply of replies) {
    const texts = reply.map(({ text }) => text ?? "");
    const offer = texts.find(isOffer);
    if (offer !== undefined) {
      const age = offer.match(SIBLING)?.slice(1).find(Boolean);
      const piece = ordered.find(isForKids);
      return { pieces: itemsIn(offer), sibling: age && piece ? { age: Number(age), piece } : undefined, asked: holds(offer, THIS_ONE) };
    }
    if (texts.some((text) => itemsIn(text).length > 0)) return null;
  }
  return null;
}

const ADD = String.raw`bhi|bi|b|too|also|as\s+well|add\w*|shamil|daal|dal|include|dono+n?|both|sab|sabhi|all|isko|isay|isey|ise|inko|inhein|chah?i?ye|chaiye|chahye|want|take|le\s*l\w*|lun\w*|loon\w*|le\s*na|lena|leni|lein|بھی|دونوں|سب|شامل|ایڈ|چاہیے|لے\s*ل\S*|لینا`;
const YES = String.raw`haan|han|hanji|yes|yep|yeah|sure|zaroor|ہاں|ضرور`;
const AROUND = String.raw`ok|okay|theek|thik|hai|he|h|hy|kar\w*|kr\w*|do|dein|den|dain|de|dijiye|please|plz|pls|ji|jee|bhai|sir|orders?|request|mein|me|main|mai|same|wal[aei]|to|tou|phir|then|aur|and|i|i'll|will|the|this|that|these|it|them|ones?|my|mera|meri|mere|mujhe|mujhy|hum|for|acha|achha|accha|great|nice|good|perfect|bhej\w*|bhijwa\w*|send|parcel|pack|is|iss|in|ye|yeh|yehi|yahi|wo|woh|us|un|hi|liye|liyay|ke|ka|ki|ko|final|sath|saath|isi|usi|ek|aik|piece|جی|ٹھیک|ہے|کر\S*|دیں|یہ|اس|میں|آرڈر|بھیج\S*`;
const ADDS = wholeWords(ADD);
const ONLY_ADDS = only(`${ADD}|${YES}|${AROUND}`);
const SAYS_YES = wholeWords(YES);
const SIZES = String.raw`\d{1,3}|x{0,3}[sl]|m|[2-5]xl|small|medium|large`;
const SIZED = String.raw`${ADD}|${YES}|${AROUND}|${SIZES}|size|number|waist|kamar|chest|seena|inch\w*|سائز|نمبر|کمر|سینہ|انچ`;
const ONLY_SIZED = only(SIZED);
// "Ji", "ok shukriya", "kar dein", "L mein": a yes to "shall I add it?", and only to that.
const AGREES = wholeWords(String.raw`${YES}|${ADD}|${SIZES}|ok|okay|okk|ji|jee|theek|thik|ach+h?a|bilkul|done|ka?r\w*|great|good|perfect|جی|ٹھیک|اچھا|بالکل|کر\S*`);
const ONLY_AGREES = only(String.raw`${SIZED}|okk|ach+h?a|bilkul|done|shukriy?a|thanks?|thank\s+you|jazak\w*|allah|khair|اچھا|بالکل|شکریہ`);
const ONLY_AGE = only(String.raw`${ADD}|${YES}|${AROUND}|\d{1,2}|sa+l|years?|yrs?|yr|y|old|size|bach\w*|bet[aeiy]\w*|child(?:ren)?|kids?|son|daughter|سال|بچ\S*|بیٹ\S*|کے|لیے|لئے|وال\S*|سائز`);
// "Doosre bachay ke liye bhi", "us ke liye bhi".
const OTHER_CHILD = /(?:\b(?:do+sr|dusr|bar|bad|chh?ot|other|second|dono|both)\w*\s+(?:wal\w+\s+)?(?:bach|bet|child|kid|son|daughter)\w*|\b(?:do+sr|dusr|bar|bad|chh?ot)\w*\s+(?:wal\w+\s+)?k[ei]y?\s+li\w+|\b(?:us|uss|un)\s*k[ei]y?\s+li\w+|\bfor\s+(?:him|her|them)\b|(?:دوسر|بڑ|چھوٹ)\S*\s+(?:بچ|بیٹ)\S*|اس\s+کے\s+لی[ےئ]\S*)/iu;

// `which`: a yes that may mean any of them, or may only mean "all right".
export type Taken = { pieces: CatalogItem[]; age?: number; which?: boolean };

// "Ye bhi hai", "jeans bhi milegi" ask for it; "ye bhi lena hai" takes it, "theek hai" agrees.
const ALL_FINE = /(?<![\p{L}\p{N}])(?:(?:theek|thik|ok|okay|sahi|ach+h?a)\s+(?:hai|he|h|hy)|ٹھیک\s+ہے)(?![\p{L}\p{N}])/giu;
const asksForOne = (words: string): boolean => ASKS_FOR_ONE.test(words.replace(ALL_FINE, " "));
const ASKS_FOR_ONE = /(?<!(?:len[aei]|chah?i?ye|karn[aei]|mangwan[aei]|orders?)\s+)(?<![\p{L}\p{N}])(?:hain?|he|hy|ho\s*g[aei]|mil\w*g[aei]|avail\w*|ہے|ہیں|ہوگا|ملے\s*گ\S*)[\s.!]*$/iu;
// Besides what names the pieces there is nothing in it but "add it" and a size: "jeans mere paas hain" takes none.
export function onlyTakes(words: string, pieces: readonly CatalogItem[]): boolean {
  const rest = tokenize(readable(words)).filter((word) => !categoryOf(word) && !pieces.some((piece) => isNameOf(piece, word))).join(" ");
  return !asksForOne(words) && (!rest || ONLY_SIZED.test(rest));
}

// "Shirt L jeans 32", "jeans shirt dono": nothing between them, and still each kind is one of those on offer.
function kindsNamed(words: string, pieces: readonly CatalogItem[]): CatalogItem[] {
  const told = tokenize(words).filter((word) => !ONLY_SIZED.test(word));
  const ofKind = [...new Set(told.map(categoryOf).filter(Boolean))].map((kind) => pieces.filter((piece) => tokenize(piece.category).some((word) => categoryOf(word) === kind)));
  return ofKind.length > 1 && ofKind.every((found) => found.length === 1) && told.every((word) => pieces.some((piece) => isNameOf(piece, word))) ? [...new Set(ofKind.flat())] : [];
}

// `named`: for each thing that the message names, those of some pieces that fit it. Questions and wishes to see more are
// no business of this.
export function takenOf({ pieces, sibling, asked }: Offer, message: string, named: (among: readonly CatalogItem[]) => CatalogItem[][]): Taken {
  const words = readable(message);
  const asks = asksForOne(words);
  if (!words.trim() || turnsDown(words, pieces)) return { pieces: [] };
  if (asked && pieces.length === 1 && !sibling && !asks && ONLY_AGREES.test(words) && AGREES.test(words)) return { pieces: [...pieces] };
  if (onlyThanks(words)) return { pieces: [] };
  const ages = [...words.matchAll(/\d+/g)].map(Number);
  const inYears = ages.length > 0 && ages.length <= 2 && ONLY_AGE.test(words);
  if (sibling && ((inYears && Math.min(...ages) <= sibling.age && Math.max(...ages) >= sibling.age) || (OTHER_CHILD.test(words) && ADDS.test(words)))) return { pieces: [sibling.piece], age: sibling.age };
  const placed = [inPlace(words, pieces, onlyNumbers(words)), pricedAt(words, pieces)].find((found) => found.length);
  if (placed) return { pieces: asks ? [] : placed };
  const kinds = kindsNamed(words, pieces);
  if (kinds.length) return { pieces: asks ? [] : kinds };
  const parts = named(pieces);
  if (parts.some((part) => part.length)) return !onlyTakes(words, parts.flat()) || parts.some((part) => !part.length) ? { pieces: [] } : parts.every((part) => part.length === 1) ? { pieces: [...new Set(parts.flat())] } : { pieces: [], which: true };
  // "Ye bhi 32 mein", "dono L mein kar dein" name the size as well.
  const all = ALL_OF_THEM.test(words) && pieces.length > 1;
  const adds = ONLY_ADDS.test(words) || ((pieces.length === 1 || all) && ADDS.test(words) && ONLY_SIZED.test(words));
  if (!adds || asks || !(ADDS.test(words) || SAYS_YES.test(words))) return { pieces: [] };
  if (all) return { pieces: [...pieces] };
  if (pieces.length + (sibling ? 1 : 0) > 1 || (pieces.length && !ADDS.test(words))) return { pieces: [], which: true };
  return sibling ? { pieces: [sibling.piece], age: sibling.age } : { pieces: [...pieces] };
}

export function whichOffered({ pieces, sibling }: Offer, language: Language, siteUrl?: string): string {
  const one = pieces.length + (sibling ? 1 : 0) === 1;
  // With the page of each: two may have one name.
  const list = listOf(pieces, siteUrl);
  return [one && pieces.length ? "" : WHICH_ONE[language], list.join("\n"), sibling ? FOR_SIBLING[language](sibling.age) : "", one && pieces.length ? THIS_ONE[language] : ""].filter(Boolean).join("\n\n");
}

// Nothing but the size is missing of what they take: it is asked for here, as no page knows of their request.
const AND: Lines = { en: " and ", roman_ur: " aur ", ur: " اور " };
const inARow = (words: readonly string[], language: Language) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(language === "ur" ? "، " : ", ")}${AND[language]}${words.at(-1)}`);
type Unsized = { product: CatalogItem; picker: SizePicker };
const GOOD_CHOICE: Lines = { en: "Good choice 👍", roman_ur: "Achi choice 👍", ur: "اچھی پسند 👍" };
const OF_EACH: Lines = { en: "Which size would you like of each?", roman_ur: "In ka kaunsa size chahiye?", ur: "ان کا کون سا سائز چاہیے؟" };
// A message of ours that is this question: the size they answer with is for the pieces it names.
export const asksTheirSize = (text: string): boolean => [GOOD_CHOICE, OF_EACH].some((lines) => Object.values(lines).some((line) => text.startsWith(line)));
export function askTheirSize(pieces: readonly Unsized[], language: Language): string {
  const sizesOf = ({ picker }: Unsized) => picker.choices.filter((choice) => choice.state === "in" || choice.state === "low").map((choice) => choice.label);
  const [first, ...more] = pieces;
  const name = `*${productLabel(first!.product)}*`;
  if (more.length) {
    const lines = pieces.map((piece) => `• *${productLabel(piece.product)}*${sizesOf(piece).length ? `: ${sizesOf(piece).join(", ")}` : ""}`).join("\n");
    return `${OF_EACH[language]}\n${lines}`;
  }
  const there = inARow(sizesOf(first!), language);
  const byAge = first!.picker.kind === "age";
  const help = there
    ? { en: `${there} ${sizesOf(first!).length > 1 ? "are" : "is"} in stock.`, roman_ur: `${there} stock mein ${sizesOf(first!).length > 1 ? "hain" : "hai"}.`, ur: `${there} اسٹاک میں ${sizesOf(first!).length > 1 ? "ہیں" : "ہے"}۔` }[language]
    : byAge
      ? { en: "The child's age is enough.", roman_ur: "Bachay ki age likh dein.", ur: "بچے کی عمر لکھ دیں۔" }[language]
      : first!.picker.measure === "chest"
        ? { en: "Not sure? Tell me the chest in inches.", roman_ur: "Pata na ho to chest inches mein bata dein.", ur: "معلوم نہ ہو تو سینہ انچ میں بتا دیں۔" }[language]
        : first!.picker.measure === "waist"
          ? { en: "The waist in inches is fine too.", roman_ur: "Waist inches mein bhi bata sakte hain.", ur: "کمر انچ میں بھی بتا سکتے ہیں۔" }[language]
          : "";
  const question = { en: `Which size of ${name} would you like?`, roman_ur: `${name} ka kaunsa size chahiye?`, ur: `${name} کا کون سا سائز چاہیے؟` }[language];
  return [GOOD_CHOICE[language], question, help].filter(Boolean).join(" ");
}
