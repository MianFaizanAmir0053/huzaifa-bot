import type { Language } from "@huzaifa/contracts";
import { sizeKey } from "../catalog/admin/validation";
import { productsByCode } from "../catalog/codes";
import type { CatalogItem } from "../catalog/search";
import { productLabel } from "../catalog/styles";
import { productsIn } from "../catalog/words";
import { wantedIn, type Wanted } from "../orders/wanted";
import { wholeWords } from "../orders/words";
import type { ShopStatus } from "../shop/settings";
import { romanNextOpen } from "./fallback";

// An order request the team has: where it stands, in the customer's words, and what they say about it afterwards. They read
// the state from the first moment on, so nobody has to ask them for the size again or send them to a page to press a button.
// Only what is known stands in it: that the team has it, and what the team does next. None of it may read as a question for
// their size (fit.ts asksSize): no "?" and no "bata dein" in a message that names one.

type Lines = Record<Language, string>;

// What the team still has to find out: sizes that nobody recorded, a colour, or which size suits them at all.
export type StillOpen = { sizes: readonly string[]; help?: boolean; colour?: string };

function checksFirst({ sizes, colour }: StillOpen, language: Language): string {
  const [size, ...more] = new Set(sizes);
  const what = [
    ...(more.length ? [{ en: "your sizes", roman_ur: "aap ke sizes", ur: "آپ کے سائز" }[language]] : size ? [{ en: `size ${size}`, roman_ur: `${size} size`, ur: `${size} سائز` }[language]] : []),
    ...(colour ? [{ en: `the colour (${colour})`, roman_ur: `colour (${colour})`, ur: `رنگ (${colour})` }[language]] : []),
  ].join({ en: " and ", roman_ur: " aur ", ur: " اور " }[language]);
  return what && { en: `checks ${what}`, roman_ur: `${what} check karegi`, ur: `${what} چیک کرے گی` }[language];
}

// "⏳ Ab team 1-2 years size check karegi", then "▫️ Phir isi chat mein confirm karegi".
function nextSteps(open: StillOpen, language: Language, status: ShopStatus): string[] {
  const helps = open.help ? { en: "helps you pick the size", roman_ur: "size chunne mein aap ki madad karegi", ur: "سائز چننے میں آپ کی مدد کرے گی" }[language] : "";
  const first = helps || checksFirst(open, language);
  const does = first || { en: "confirms it with you here in this chat", roman_ur: "isi chat mein aap se confirm karegi", ur: "اسی چیٹ میں آپ سے کنفرم کرے گی" }[language];
  const next: Lines = status.open
    ? { en: `Next: our team ${does}`, roman_ur: `Ab team ${does}`, ur: `اب ٹیم ${does}` }
    : {
        en: `The shop is closed right now (${status.hoursLabel}). Once it opens (${status.nextOpenLabel}), our team ${does}`,
        roman_ur: `Shop abhi band hai (timing ${status.hoursLabel}). ${sentence(romanNextOpen(status) ?? "khulne")} ke baad team ${does}`,
        ur: `دکان ابھی بند ہے (اوقات ${status.hoursLabel})۔ کھلنے کے بعد ٹیم ${does}`,
      };
  const then: Lines = { en: "Then it confirms your order here in this chat", roman_ur: "Phir isi chat mein order confirm karegi", ur: "پھر اسی چیٹ میں آرڈر کنفرم کرے گی" };
  return [`⏳ ${next[language]}`, ...(first ? [`▫️ ${then[language]}`] : [])];
}

const sentence = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

const HEADING: Lines = { en: "*Order status*", roman_ur: "*Order status*", ur: "*آرڈر اسٹیٹس*" };
const WITH_TEAM: Lines = { en: "✅ Our team has your request", roman_ur: "✅ Request team ko mil gayi", ur: "✅ ریکویسٹ ٹیم کو مل گئی" };
const NOTHING_TO_DO: Lines = { en: "That's all we need from you.", roman_ur: "Aap ko ab kuch aur nahi karna.", ur: "اب آپ کو کچھ اور نہیں کرنا۔" };
const TO_CHANGE: Lines = {
  en: "To change or add something, just write it here.",
  roman_ur: "Kuch badalna ya add karna ho to yahin likh dein.",
  ur: "کچھ بدلنا یا شامل کرنا ہو تو یہیں لکھ دیں۔",
};

// Below an order the team just got, from the website or in words. `closing`: false while something else of it is still
// theirs to answer; a text is what else would help (their exact chest).
export function requestStatus(open: StillOpen, language: Language, status: ShopStatus, closing: boolean | string = true): string {
  const steps = [HEADING[language], WITH_TEAM[language], ...nextSteps(open, language, status)].join("\n");
  const end = closing === false ? "" : typeof closing === "string" ? `${closing}\n${TO_CHANGE[language]}` : `${NOTHING_TO_DO[language]} ${TO_CHANGE[language]}`;
  return [steps, end].filter(Boolean).join("\n\n");
}

// The same in one line, below an answer that hands an order over or is about something else.
export const requestInShort = (language: Language, status: ShopStatus): string =>
  ({
    en: `*Order status*: with our team ✅ waiting to be confirmed${status.open ? "" : ` ${status.nextOpenLabel}`} ⏳`,
    roman_ur: `*Order status*: request team ke paas hai ✅ ${status.open ? "" : `${romanNextOpen(status)} ke baad `}confirm hona baqi ⏳`,
    ur: `*آرڈر اسٹیٹس*: ریکویسٹ ٹیم کے پاس ہے ✅ ${status.open ? "" : "کھلنے کے بعد "}کنفرم ہونا باقی ⏳`,
  })[language];
// Whether one of our messages told them the state.
export const tellsState = (said: string): boolean => Object.values(HEADING).some((heading) => said.includes(heading));

// What the team has of them already, when they add a piece to it.
export const alongWith = ({ pieces }: Pick<TeamsOrder, "pieces">, language: Language): string =>
  ({ en: "Your earlier request stays as it is: ", roman_ur: "Pehle wali request bhi saath hai: ", ur: "پہلے والی ریکویسٹ بھی ساتھ ہے: " })[language] + pieces.map((wanted) => named(wanted, language)).join(", ");

// ---- What the team has, read back from the reason it was called in with.

export type TeamsOrder = { pieces: Wanted<CatalogItem>[]; cancelled: boolean };

const ORDERS = String.raw`wants?\s+to\s+(?:order|buy|purchase|confirm)|ordered\s+on\s+the\s+website|still\s+waits?\s+for\s+their\s+order|wants?\s+to\s+change\s+their\s+order|sent\s+their\s+details\s+for\s+their\s+order`;
const CANCELS = String.raw`wants?\s+to\s+cancel\s+their\s+order`;
const OF_AN_ORDER = new RegExp(String.raw`^\s*(?:${ORDERS}|${CANCELS})\b\s*:?`, "i");
const OF_A_CANCELLED = new RegExp(String.raw`^\s*(?:${CANCELS})\b`, "i");

// Null when the team was called in for something else, or the reason names no piece of the shop.
export function teamsOrderIn(reason: string, catalog: readonly CatalogItem[]): TeamsOrder | null {
  if (!OF_AN_ORDER.test(reason)) return null;
  const pieces = wantedIn(reason.replace(OF_AN_ORDER, ""), (part) => {
    const coded = productsByCode(part, catalog);
    return coded.length ? coded : productsIn(part, catalog);
  });
  return pieces?.length ? { pieces, cancelled: OF_A_CANCELLED.test(reason) } : null;
}

// "*Starz Kid Trouser*, 1-2 years size × 2".
function named({ piece, sizes, quantity = 1 }: Wanted<CatalogItem>, language: Language): string {
  const size = sizes.length ? { en: `, size ${sizes.join(" and ")}`, roman_ur: `, ${sizes.join(" aur ")} size`, ur: `، ${sizes.join(" اور ")} سائز` }[language] : "";
  return `*${productLabel(piece)}*${size}${quantity > 1 ? ` × ${quantity}` : ""}`;
}

const sameSizes = (one: readonly string[], other: readonly string[]): boolean => one.length === other.length && one.every((size) => other.some((known) => sizeKey(known) === sizeKey(size)));
// The very same again: this piece, and no size or number that the team doesn't know.
export const hasAlready = ({ pieces }: TeamsOrder, { product, sizes, quantity }: { product: CatalogItem; sizes: readonly string[]; quantity?: number }): boolean =>
  pieces.some((known) => known.piece.id === product.id && (!sizes.length || sameSizes(sizes, known.sizes)) && (quantity === undefined || quantity === (known.quantity ?? 1)));

// With its code only when another piece has that name, too.
export const nameForTeam = (piece: CatalogItem, catalog: readonly CatalogItem[]): string => {
  const label = productLabel(piece);
  return catalog.some((other) => other.id !== piece.id && productLabel(other) === label) ? `${label} (${piece.sku})` : label;
};
// "Starz Kid Trouser, size 1-2 years; BDG Hoodie, size L, 2 pieces", as the reason of a request names them.
export const piecesForTeam = (pieces: readonly Wanted<CatalogItem>[], catalog: readonly CatalogItem[]): string =>
  pieces.map(({ piece, sizes, quantity = 1 }) => [nameForTeam(piece, catalog), sizes.length && `size ${sizes.join(" and ")}`, quantity > 1 && `${quantity} pieces`].filter(Boolean).join(", ")).join("; ");
export const waitsReason = ({ pieces }: TeamsOrder, catalog: readonly CatalogItem[]): string => `Still waits for their order: ${piecesForTeam(pieces, catalog)}`;
export const wishReason = ({ pieces }: TeamsOrder, wants: WishOf, catalog: readonly CatalogItem[]): string =>
  `${wants === "details" ? "Sent their details for their order" : `Wants to ${wants} their order`}: ${piecesForTeam(pieces, catalog)}`;

// ---- What they say about it.

// "L mein hai", "M available", "large mil jayega": asks whether a piece comes in it, without a question mark.
const ASKS_IF_IT_COMES = wholeWords(
  String.raw`(?:mein|main|mai|me|in)\s+(?:bhi\s+)?(?:hai|he|hy|h|ho\s*g[ai])|avail\w*|stock|mil\s*(?:jay|ja|sak)\w*|mil[ae]?g[aei]|(?:میں|مے)\s+(?:ہے|ہو\s*گ\S*)|دستیاب|مل\s*(?:جائے|سکت)\S*|ملے\s*گ\S*`,
);
export const asksIfItComes = (text: string): boolean => ASKS_IF_IT_COMES.test(text);

// "Order button kaunsa hai?", "order ka option nahi aa raha": they look for a way to send what the team has already.
const LOOKS_FOR_BUTTON = wholeWords(
  String.raw`butt?ons?|batt?an|click\w*|press(?:ed|ing)?|tap(?:ped|ping)?|dab[ae]\w*|options?(?=[^.?!]*(?:nahi|nhi|nai|kahan|kidhar|order|not|where))|بٹن|دبا\S*|کلک|آپشن(?=[^.?!؟]*(?:نہیں|کہاں|آرڈر))`,
);
// "Kab confirm hoga?", "koi jawab nahi aya", "any update?".
const ASKS_STATE = wholeWords(
  String.raw`(?:kab|when)\s+(?:tak\s+)?(?:confirm|jawab|reply|bata)\w*|confirm\w*\s+(?:kab|hua|huwa|ho\s*(?:gay?a|gya|ga)|nahi|nhi|nai|yet)|(?:koi\s+|any\s+)?(?:jawab|reply|response|update)\s+(?:nahi|nhi|nai|kab|yet)|(?:koi|any|no)\s+(?:jawab|reply|response|update)|status|kitni\s+der|how\s+long|کب\s+(?:تک\s+)?(?:کنفرم|جواب)|کنفرم\s+(?:کب|ہوا|ہو\s*گ\S*|نہیں)|(?:کوئی\s+)?جواب\s+(?:نہیں|کب)|اسٹیٹس|سٹیٹس|کتنی\s+دیر`,
);
// "Size bata chuka hun", "baar baar wohi", "do teen dafa likh diya".
const TOLD_ALREADY = wholeWords(
  String.raw`baa?r\s*baa?r|bar\s*bar|(?:kitni|kai|do|teen|[2-9])\s+(?:teen\s+)?(?:dafa|dafe|baa?r|martaba)|(?:bata|btaa?|likh|bhej|bh[ei]j|keh|kah|select|choose)\s*(?:to\s+|bhi\s+|tou\s+)*(?:kar\s+|kr\s+)?(?:diy\w*|dia|di|chuk\w*)|(?:already|again\s+and\s+again|so\s+many\s+times|(?:two|three|many)\s+times|i\s+(?:just\s+)?(?:told|said|gave))|same\s+(?:message|msg|cheez|reply)|(?:yehi|yahi|wohi|wahi)\s+(?:cheez\w*\s+|message\s+|msg\s+)?(?:aa|aaja|aa\s+ja|likha|bol|puch|pooch)\w*|بار\s*بار|(?:کتنی|کئی|دو|تین)\s+(?:دفعہ|بار|مرتبہ)|(?:بتا|لکھ|بھیج|کہہ)\s*(?:تو\s+|بھی\s+)*(?:دیا|دی|چک\S*)`,
);

// How they speak of it: "how" looks for a way to order, "told" has said it all before. Null when it isn't about that.
// `how`, `placed`: whether they ask how to order, and about an order of theirs, as the orchestrator reads it.
export type AsksOf = "how" | "told" | "state";
export const asksOfRequest = (text: string, { how, placed }: { how: boolean; placed: boolean }): AsksOf | null =>
  TOLD_ALREADY.test(text) ? "told" : how || LOOKS_FOR_BUTTON.test(text) ? "how" : placed || ASKS_STATE.test(text) ? "state" : null;

const SORRY: Lines = { en: "Sorry that you had to say it again. ", roman_ur: "Maazrat, aap ko ye dobara likhna para. ", ur: "معذرت، آپ کو یہ دوبارہ لکھنا پڑا۔ " };
const OPENINGS: Record<AsksOf, [Lines, Lines]> = {
  state: [
    { en: "Your order request is with our team 👍", roman_ur: "Ji, aap ki order request team ke paas hai 👍", ur: "جی، آپ کی آرڈر ریکویسٹ ٹیم کے پاس ہے 👍" },
    { en: "Yes, our team has it and is next 👍", roman_ur: "Ji haan, request team ko mil chuki hai, baari aate hi jawab aayega 👍", ur: "جی ہاں، ریکویسٹ ٹیم کو مل چکی ہے، باری آتے ہی جواب آئے گا 👍" },
  ],
  how: [
    { en: "No button needed: your order request went to our team from this chat 👍", roman_ur: "Koi button dabane ki zaroorat nahi, aap ki order request isi chat se team ko mil gayi hai 👍", ur: "کوئی بٹن دبانے کی ضرورت نہیں، آپ کی آرڈر ریکویسٹ اسی چیٹ سے ٹیم کو مل گئی ہے 👍" },
    { en: "You can leave the page: the request is with our team already 👍", roman_ur: "Page par ab kuch nahi karna, request team ke paas pohanch chuki hai 👍", ur: "پیج پر اب کچھ نہیں کرنا، ریکویسٹ ٹیم کے پاس پہنچ چکی ہے 👍" },
  ],
  told: [
    { en: "I have it all, and so does our team 👍", roman_ur: "Sab note hai, aap ki order request team ke paas hai 👍", ur: "سب نوٹ ہے، آپ کی آرڈر ریکویسٹ ٹیم کے پاس ہے 👍" },
    { en: "Nothing is missing any more: our team has your request 👍", roman_ur: "Ab kuch reh nahi gaya, request team ko mil chuki hai 👍", ur: "اب کچھ رہ نہیں گیا، ریکویسٹ ٹیم کو مل چکی ہے 👍" },
  ],
};

// The state once more, when they ask for it, order the same again or look for a button: what the team has, and what comes
// next. `lately`: what we said in the last replies, never to be repeated word for word. `reminded`: the team was just told that
// they still wait. `unrecorded`: the sizes that the team has to look for.
export function stateOfRequest(
  { pieces }: TeamsOrder,
  asks: AsksOf,
  language: Language,
  status: ShopStatus,
  { lately = [], reminded = false, unrecorded = [], colour }: { lately?: readonly string[]; reminded?: boolean; unrecorded?: readonly string[]; colour?: string } = {},
): string {
  const [first, second] = OPENINGS[asks];
  const said = (lines: Lines) => lately.some((text) => text.includes(lines[language]));
  const opening = said(first) && !said(second) ? second : first;
  const lines = pieces.map((wanted) => named(wanted, language));
  const again: Lines = { en: "I've just reminded our team that you're waiting.", roman_ur: "Team ko abhi dobara yaad dila diya hai ke aap intezar mein hain.", ur: "ٹیم کو ابھی دوبارہ یاد دلا دیا ہے کہ آپ انتظار میں ہیں۔" };
  return [
    `${asks === "told" ? SORRY[language] : ""}${opening[language]}`,
    [...lines, ...nextSteps({ sizes: unrecorded, colour }, language, status)].join("\n"),
    ...(reminded ? [again[language]] : []),
  ].join("\n\n");
}

// "Cancel kar dein", "address change karna hai", or where to send it: only the team can, and it has just been told.
export type WishOf = "cancel" | "change" | "details";
export function wishPassedOn({ pieces }: TeamsOrder, wants: WishOf, language: Language, status: ShopStatus): string {
  const names = pieces.map(({ piece }) => `*${productLabel(piece)}*`).join(", ");
  const passedOn: Record<typeof wants, Lines> = {
    cancel: { en: `Okay, I've told our team to cancel your request for ${names}.`, roman_ur: `Theek hai, team ko bata diya hai ke ${names} ki request cancel karni hai.`, ur: `ٹھیک ہے، ٹیم کو لکھ دیا ہے کہ ${names} کی ریکویسٹ کینسل کرنی ہے۔` },
    change: { en: `Noted, I've passed your change for ${names} on to our team.`, roman_ur: `Note kar liya, ${names} ki request mein ye tabdeeli team ko bhej di hai.`, ur: `نوٹ کر لیا، ${names} کی ریکویسٹ میں یہ تبدیلی ٹیم کو بھیج دی ہے۔` },
    details: { en: `Noted, our team has your details for ${names} now.`, roman_ur: `Shukriya, aap ki details ${names} ki request ke saath team ko bhej di hain.`, ur: `شکریہ، آپ کی تفصیل ${names} کی ریکویسٹ کے ساتھ ٹیم کو بھیج دی ہے۔` },
  };
  const confirms: Lines = status.open
    ? { en: "It confirms that here in this chat.", roman_ur: "Wo isi chat mein confirm karegi.", ur: "وہ اسی چیٹ میں کنفرم کرے گی۔" }
    : { en: `It confirms that here in this chat once we open (${status.nextOpenLabel}).`, roman_ur: `${sentence(romanNextOpen(status) ?? "khulne")} ke baad wo isi chat mein confirm karegi.`, ur: "دکان کھلنے کے بعد وہ اسی چیٹ میں کنفرم کرے گی۔" };
  return `${passedOn[wants][language]} ${confirms[language]}`;
}
