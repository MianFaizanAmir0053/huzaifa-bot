import type { Language } from "@huzaifa/contracts";
import { sizeKey } from "../catalog/admin/validation";
import { hasSizeInStock, hasUnknownSizes, isInStock, totalStock, type CatalogItem } from "../catalog/search";
import { productLabel } from "../catalog/styles";

// In stock or not, said by code to someone who wants to buy. The website's stock follows the shop's till (pos/) and is read
// for every message, so it is never a question for the team. The till has no sizes: whether theirs is left is one, for a
// piece that nobody recorded the sizes of.

type Lines = Record<Language, string>;

// `checked`: the till has just reported, or nothing can have been sold since (pos/overview.ts).
const justNow = (language: Language, checked: boolean): string => (checked ? { en: " (just checked)", roman_ur: " (abhi check kiya hai)", ur: " (ابھی چیک کیا ہے)" }[language] : "");

// Below one piece of an order. `size`: theirs, when it is recorded in stock.
export function pieceInStock(size: string | null, language: Language, checked: boolean): string {
  const says: Lines = size
    ? { en: `Size ${size} is in stock`, roman_ur: `${size} size stock mein hai`, ur: `${size} سائز اسٹاک میں ہے` }
    : { en: "This piece is in stock", roman_ur: "Ye piece stock mein hai", ur: "یہ پیس اسٹاک میں ہے" };
  return `✅ ${says[language]}${justNow(language, checked)}`;
}

// Below all the pieces of an order taken in the chat (orders/texts.ts), which are looked up again at every step of it.
export function orderInStock(pieces: number, language: Language, checked: boolean): string {
  const says: Lines = pieces > 1 ? { en: "All in stock", roman_ur: "Sab stock mein hain", ur: "سب اسٹاک میں ہیں" } : { en: "In stock", roman_ur: "Stock mein hai", ur: "اسٹاک میں ہے" };
  return `✅ ${says[language]}${justNow(language, checked)}`;
}

// The sizes and the colour that nobody recorded: all that is still open. Empty without any.
export function leftToConfirm(sizes: readonly string[], language: Language, colour?: string): string {
  const [size, ...more] = new Set(sizes);
  const open = [
    ...(more.length ? [{ en: "your sizes", roman_ur: "aap ke sizes", ur: "آپ کے سائز" }[language]] : size ? [inWords([size], language)] : []),
    ...(colour ? [{ en: `the colour (${colour})`, roman_ur: `colour (${colour})`, ur: `رنگ (${colour})` }[language]] : []),
  ];
  if (!open.length) return "";
  const what = open.join(AND[language]);
  return {
    en: `Only ${what} ${more.length || open.length > 1 ? "are" : "is"} left to confirm.`,
    roman_ur: `Bas ${what} confirm karna baqi ${more.length ? "hain" : "hai"}.`,
    ur: `بس ${what} کنفرم کرنا باقی ${more.length ? "ہیں" : "ہے"}۔`,
  }[language];
}

// A piece they want to buy, in these sizes (none: it comes in no sizes, or they never said), and how many of it. `colour`:
// one they asked for that isn't recorded.
export type Wish = { product: CatalogItem; sizes: readonly string[]; quantity?: number; colour?: string };

const AND: Lines = { en: " and ", roman_ur: " aur ", ur: " اور " };
const inWords = (sizes: readonly string[], language: Language): string => {
  const all = sizes.join(AND[language]);
  return { en: `size${sizes.length > 1 ? "s" : ""} ${all}`, roman_ur: `${all} size`, ur: `${all} سائز` }[language];
};

// "✅ *Zara Hoodie* stock mein hai (abhi check kiya hai). Bas L size confirm karna baqi hai." Below the answer to an order in
// words. Also what isn't there: the piece, their size, or as many as they want.
export function stockLine({ product, sizes, quantity = 1, colour }: Wish, language: Language, checked: boolean): string {
  const name = `*${productLabel(product)}*`;
  const now = justNow(language, checked);
  const end = language === "ur" ? "۔" : ".";
  const inStock = (what: string, several = false): string =>
    `${what} ${{ en: `${several ? "are" : "is"} in stock`, roman_ur: `stock mein ${several ? "hain" : "hai"}`, ur: `اسٹاک میں ${several ? "ہیں" : "ہے"}` }[language]}`;
  const notInStock = (what: string, several = false): string =>
    `${what} ${{ en: `${several ? "aren't" : "isn't"} in stock`, roman_ur: `stock mein nahi ${several ? "hain" : "hai"}`, ur: `اسٹاک میں نہیں ${several ? "ہیں" : "ہے"}` }[language]}`;
  if (!isInStock(product)) return `${notInStock(name)}${now}${end}`;
  const there = sizes.filter((size) => hasSizeInStock(product, size));
  const others = sizes.filter((size) => !there.includes(size));
  const unrecorded = hasUnknownSizes(product);
  // Every size is written down, and theirs isn't among them.
  const gone = unrecorded ? [] : others;
  if (gone.length === sizes.length && gone.length) return `${name}: ${notInStock(inWords(gone, language), gone.length > 1)}${now}${end}`;
  const goneToo = gone.length ? `${sentence(notInStock(inWords(gone, language), gone.length > 1))}${end}` : "";
  const beside = [goneToo, leftToConfirm(unrecorded ? others : [], language, colour)].map((said) => said && ` ${said}`).join("");
  const pieces = piecesLeft(product, sizes.length === 1 && !unrecorded ? sizes[0] : undefined);
  if (quantity > pieces) {
    const what = there.length ? `${name}, ${inWords(there, language)}` : name;
    const only = { en: `only ${pieces} ${pieces > 1 ? "pieces are" : "piece is"} in stock`, roman_ur: `sirf ${pieces} piece stock mein ${pieces > 1 ? "hain" : "hai"}`, ur: `صرف ${pieces} پیس اسٹاک میں ${pieces > 1 ? "ہیں" : "ہے"}` }[language];
    return `${what}: ${only}${now}${end}${beside}`;
  }
  return `✅ ${there.length ? `${name}: ${inStock(inWords(there, language), there.length > 1)}` : inStock(name)}${now}${end}${beside}`;
}

const sentence = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

// How many there are of it, or of that size where the sizes are recorded.
export const piecesLeft = (product: CatalogItem, size?: string): number =>
  totalStock(size && hasSizeInStock(product, size) ? { variants: product.variants.filter((variant) => sizeKey(variant.size) === sizeKey(size)) } : product);

// To an order for nothing that can be had. `similarFollows`: pieces like it go out right after this.
export function soldOutAnswer(products: readonly CatalogItem[], language: Language, checked: boolean, similarFollows: boolean): string {
  const lines = products.map((product) => stockLine({ product, sizes: [] }, language, checked)).join("\n");
  const sorry = { en: "Sorry, ", roman_ur: "Sorry, ", ur: "معذرت، " }[language];
  return `${sorry}${lines}${similarFollows ? "" : ` ${{ en: "Should I show you something else?", roman_ur: "Kuch aur dikha doon?", ur: "کچھ اور دکھا دوں؟" }[language]}`}`;
}

// For the owner, who then knows how many there are to look for: "3", or "2 in size L" when that is recorded.
export const stockForOwner = (product: CatalogItem, size?: string): string => `${piecesLeft(product, size)}${size && hasSizeInStock(product, size) ? ` in size ${size}` : ""}`;

// ---- What the model says about it.

// Why it calls the team in for a size: "Asks to check size L of Zara Hoodie". Whether the piece is there is no part of that.
export const ASKS_SIZE_REASON =
  /^\s*asks?\s+(?:to\s+(?:check|confirm)|if|whether|for|about)\b(?!.*\b(?:exchang\w*|return\w*|replac\w*|refund\w*|wrong|order\w*|chart|guide|back\s+in|restock\w*)\b).*\bsizes?\b/i;

// The team called in for nothing but whether a piece is there, which the data has: "Asks if Zara Hoodie is available". Any
// other word may be a question that only the team can answer.
const NO_MORE_THAN_STOCK = new Set(
  "a about all an any are ask asked asking asks availability availabe available check confirm currently customer does for have how i if in is it its item know left many more need now of one or pc pcs piece pieces product products right shop some status still stock team that the there these they this to us want wants we whether with you".split(" "),
);
const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
export function asksOnlyStock(reason: string, products: Iterable<CatalogItem>): boolean {
  if (!/\b(?:stock|availab\w*)\b/i.test(reason)) return false;
  const names = new Set([...products].flatMap(({ name, sku, category }) => wordsOf(`${name} ${sku} ${category}`)));
  return wordsOf(reason).every((one) => NO_MORE_THAN_STOCK.has(one) || names.has(one) || names.has(one.replace(/s$/, "")) || /^\d{1,2}$/.test(one));
}

const word = (pattern: string) => String.raw`(?<![\p{L}\p{N}])(?:${pattern})(?![\p{L}\p{N}])`;
const STOCK = word("stock|availability|available|اسٹاک|سٹاک|دستیابی|دستیاب");
const OR_NOT = String.raw`(?:hai|hain|he|ہے|ہیں)\s+(?:ya|k|ke|یا)\s+(?:nahi|nhi|nai|nahin|نہیں)`;
// Between the two: "stock mein bhi check", "available hai ya nahi, check".
const BETWEEN = String.raw`(?:[\s,،]+(?:ki|ka|ke|ko|mein|me|main|bhi|pehle|abhi|se|liye|lie|team|status|aur|or|and|hone|ye|${OR_NOT}|کی|کا|کے|کو|میں|بھی|پہلے|ابھی|سے|لیے|لئے|ٹیم|اور|یہ))*`;
const LOOK = word(String.raw`check|confirm|verify|pata|pta|po{1,2}ch\w*|puch\w*|dekh(?=\s*(?:kar|kr|ke)\b)|چیک|کنفرم|پتہ|پتا|پوچھ\S*`);
// Not "stock check kiya hai", "stock confirm hai": that was looked up already.
const NOT_DONE = String.raw`(?!\s*(?:kiya|kia|ki\s+hai|kar\s*li(?:ya|a)|kr\s*li(?:ya|a)|ho\s*(?:gaya|gya)|hai(?!\p{L})|he(?!\p{L})|کیا|کر\s*لیا|ہو\s*گیا|ہے))`;
const LOOKS_UP = [
  // "Team stock check kar ke", "size ki availability confirm karegi", "available hai ya nahi, team check kar legi".
  new RegExp(String.raw`${STOCK}${BETWEEN}[\s,،]+(?:(?:hamari\s+|ہماری\s+)?(?:team|main|mai|ٹیم|میں)\s+)?${LOOK}${NOT_DONE}`, "iu"),
  // "I'll ask the team whether it's available".
  new RegExp(String.raw`${word("ask|asking")}\s+(?:[\p{L}'’]+\s+){0,3}(?:if|whether|about)\s+(?:[\p{L}\p{N}'’]+\s+){0,6}?${word("in\\s+stock|stock|available|availability")}`, "iu"),
  // "Our team will check if it's in stock", "let me confirm the availability".
  new RegExp(String.raw`${word("check|checking|confirm|confirming|verify|see|find\\s+out|make\\s+sure")}(?!\s+(?:kar|kr|ho)\w*)(?:\s+(?!orders?\b|once\b|when\b)[\p{L}\p{N}'’]+){0,8}?\s+${word("in\\s+stock|stock|available|availability")}`, "iu"),
  // "Team check karegi ke ye available hai ya nahi".
  new RegExp(String.raw`${LOOK}\s+(?:kar|kr|کر)\p{L}*(?:\s+[\p{L}\p{N}'’]+){0,8}?\s+${STOCK}(?:\s+(?:mein|me|main|میں))?\s+${OR_NOT}`, "iu"),
];
// "You can check the sizes on the website".
const THEY_LOOK = /\b(?:you\s+can|you'll\s+find|feel\s+free)\b|(?<!\p{L})sakt[aei]y?(?!\p{L})|سکت[اےی]/iu;
const looksUp = (sentence: string): boolean => LOOKS_UP.some((pattern) => pattern.test(sentence)) && !THEY_LOOK.test(sentence);

const SENTENCES = /(?<=[.!?۔؟\n])(?=\s|\p{L})/u;
export const leavesStockOpen = (messages: readonly string[]): boolean => messages.some((message) => message.split(SENTENCES).some(looksUp));

// The part of a sentence that says it, when it goes on: "Team [stock check kar ke] order confirm karegi".
const ON_THE_WAY = [
  new RegExp(String.raw`(?:(?:pehle|پہلے)\s+)?${word("stock|availability|اسٹاک|سٹاک|دستیابی")}(?:\s+(?:ki|ka|mein|me|bhi|pehle|کی|میں|بھی))*\s+${word("check|confirm|verify|چیک|کنفرم")}\s*(?:(?:kar|kr)\s*(?:ke|k|kay)?|karke|krke|kar(?:ay|e)?gi\s+(?:aur|or|phir)|کر\s+کے|کرے\s+گی\s+اور)\s+(?=\p{L})`, "giu"),
  new RegExp(String.raw`${word("check|confirm|verify")}\s+(?:(?:if|whether|that)\s+(?:it'?s|it\s+is|they'?re|they\s+are|this\s+is)\s+(?:in\s+stock|available)|(?:the\s+|its\s+)?(?:stock|availability))(?:\s+first)?\s+(?:and|then)\s+(?:then\s+)?(?=\p{L})`, "giu"),
];

const bySentence = (messages: readonly string[], keep: (sentence: string) => string): string[] => messages.map((message) => message.split(SENTENCES).map(keep).join("").trim()).filter(Boolean);

// What it says without that somebody still looks whether a piece is in stock, though the data says it is. `teamStays`: the
// team is called in for more than that, so the rest of such a sentence is still true.
export const withoutStockCheck = (messages: readonly string[], teamStays = true): string[] =>
  bySentence(messages, (sentence) => {
    if (!looksUp(sentence)) return sentence;
    const cut = teamStays ? ON_THE_WAY.reduce((said, part) => said.replace(part, ""), sentence) : "";
    return looksUp(cut) ? "" : cut;
  });

// The same without anything the team would do: nobody is called in after all.
export const withoutTeam = (messages: readonly string[]): string[] => bySentence(messages, (sentence) => (/\bteam\b|ٹیم/iu.test(sentence) ? "" : sentence));
