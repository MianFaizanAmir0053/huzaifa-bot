import { randomUUID } from "node:crypto";
import type { Language, OutboundAction } from "@huzaifa/contracts";
import { isUnknownSize, normalizeSize, sizeKey } from "../catalog/admin/validation";
import { hasUnknownSizes, inStockSizes, isInStock, type CatalogItem } from "../catalog/search";
import { productLabel, type StyleIndex } from "../catalog/styles";
import { traitsOf } from "../catalog/traits";
import { colorOf, tokenize } from "../catalog/vocabulary";
import { choiceFor, sizePicker, type SizeChoice } from "../storefront/sizes";
import { catalogUrl, categoryUrl, liveCategory, productUrl } from "./links";

// The model writes the words; code writes the facts. Products are referenced by short per-turn refs
// ("P1") because models copy those reliably, unlike 36-character UUIDs.
export type ProductRefs = {
  byRef: Map<string, CatalogItem>;
  refOf: Map<string, string>;
};

export function createProductRefs(): ProductRefs {
  return { byRef: new Map(), refOf: new Map() };
}

export function refFor(refs: ProductRefs, product: CatalogItem): string {
  const existing = refs.refOf.get(product.id);
  if (existing) return existing;
  const ref = `P${refs.byRef.size + 1}`;
  refs.byRef.set(ref, product);
  refs.refOf.set(product.id, ref);
  return ref;
}

export type DraftReply = {
  language: Language;
  // 1–3 short WhatsApp messages. Product cards go right after the one pointing at them (👇), else after the first.
  messages: string[];
  // Product refs to send as cards (photo, name, price and in-stock sizes are added by code).
  showProducts: string[];
};

const pkr = new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 });
// Plain spaces: some WhatsApp clients render the formatter's non-breaking space oddly.
export const formatPrice = (value: number) => pkr.format(value).replace(/ /g, " ");

// ---- Fact checks. They run on the model's own words with tags masked, so product names inserted by
// code ("3 Piece Lawn Suit") can never look like an invented stock count.

const DIGITS = "0-9٠-٩۰-۹";
const NUMBER = `[${DIGITS}][${DIGITS},]*`;
// "Rs 2,450", "Rs: 2450", "2450 rupay", "PKR2450", "2450/-", "۲۴۵۰ روپے"
const CURRENCY_AMOUNT = new RegExp(String.raw`(?:\brs\.?|\bpkr|₨|روپے)\s*[:.]?\s*(${NUMBER})|(${NUMBER})\s*(?:\brs\b|\bpkr\b|rupees?|rupay|rupaye|روپے|\/-)`, "gi");
// "20% off", "20 percent off", "flat 500 off", "500 ka discount"
const DISCOUNT = new RegExp(String.raw`(${NUMBER})\s*(?:%|percent|fisad|فیصد)\s*(?:off|discount|kam|chhoot|sale|رعایت)|\bflat\s*(${NUMBER})\s*off\b|(${NUMBER})\s*(?:ka|ki|ke)?\s*discount`, "gi");
// Any other 3+ digit number could be a price ("Ye 2450 ka hai", "qeemat sirf 2450"); "100% cotton" is not.
const BARE_NUMBER = new RegExp(String.raw`(?<![${DIGITS},.])(${NUMBER})(?![${DIGITS}])(?!\s*%)`, "g");
// Stock counts: "sirf 2 bache hain", "5 pieces left", "M size 3 available hain". "3 piece suit" and
// "2 pieces wala suit" are garment styles, not counts.
const GARMENT_AFTER = String.raw`(?!\s+(?:suit|suits|wala|wali|wale|set|sets|dress|jora|jore|ka|ki|ke|lawn|kurta)\b)`;
const QUANTITY = new RegExp(
  String.raw`(?<![${DIGITS}])${NUMBER}\s*(?:hi\s+)?(?:pcs|pieces${GARMENT_AFTER}|units?|bache|bachay|bachy|baqi|remaining|left|in stock|stock mein|available|mojood|maujood|عدد|باقی)\b|(?<![${DIGITS}])${NUMBER}\s*(?:pc|piece)\s+(?:hi\s+)?(?:left|bache|bachay|baqi|remaining)\b`,
  "i",
);

// Size availability stated without a {{size}} tag. Size mentions are marked first: only uppercase letters count
// ("it's", "I m", Roman Urdu "m" for "mein" are not sizes), numbers only as "size 32" / "32 number".
const SIZE_MARK = " ⟪sz⟫ ";
function markSizes(text: string): string {
  return text
    .replace(/\bsize\s+(?:no\.?\s*)?(?:\d{1,2}|xxxl|xxl|xl|xxs|xs|s|m|l)\b/gi, SIZE_MARK)
    .replace(/\b(?:\d{1,2}|xxxl|xxl|xl|xxs|xs|s|m|l)\s+(?:size|number|no\.?)(?![\p{L}])/giu, SIZE_MARK)
    .replace(/(?<![\p{L}\p{N}'’])(?:[2-5]XL|XXXL|XXL|XL|XXS|XS|S|M|L)(?![\p{L}\p{N}'’])/gu, SIZE_MARK)
    .replace(/\b(?:extra[\s-]*large|small|medium|large|free[\s-]*size)\b/gi, SIZE_MARK);
}
const AVAILABILITY = String.raw`(?:available|availab\w*|in\s+stock|stock\s+mein|khatam|sold\s+out|out\s+of\s+stock|mil\s+(?:jayega|jaye\s*ga|jayegi|sakta|sakti|jata|jati)|mojood|maujood|aata|aati|hai|hain|nahi|nhi)`;
const SIZE_CLAIM = new RegExp(
  String.raw`⟪sz⟫\s*(?:(?:is|are|bhi|mein|me|main|abhi|size)\s+){0,2}${AVAILABILITY}\b|\b(?:available|in\s+stock|comes?|have\s+(?:it|this|them|these)?|got\s+(?:it|this)?)\s*in\s+⟪sz⟫|⟪sz⟫\s*سائز\s*(?:دستیاب|موجود|ختم)`,
  "i",
);
// Case-insensitive: models sometimes write {{Product:P1}}. {{sizes:P1}} lists every size in stock.
const TAG = /\{\{\s*(product|sizes|size)\s*:\s*([A-Za-z0-9]+)\s*(?::\s*([^}]{1,20}))?\}\}/gi;
// {{catalog}} and {{catalog:<category>}}: the website, or one category on it; code writes the link. Punctuation right
// after the link is taken with it, so it can't stick to the address ("…?category=kurta." would break the filter).
const CATALOG_TAG = /\{\{\s*catalog\s*(?::\s*([^{}]{0,40}?))?\s*\}\}([.,!?;:۔]+(?=\s|$))?/giu;
// {{order:P1}} and {{order:P1:L}}: the piece's page on the website, where one button sends the order into this chat.
const ORDER_TAG = /\{\{\s*order\s*:\s*([A-Za-z0-9]+)\s*(?::\s*([^{}]{0,20}?))?\s*\}\}([.,!?;:۔]+(?=\s|$))?/giu;
const LINK_TAG = String.raw`\{\{\s*(?:catalog\s*(?::[^{}]{0,40})?|order\s*:[^{}]{0,40})\}\}`;
const HAS_LINK_TAG = new RegExp(LINK_TAG, "i");
const LINK_TAG_MASK = new RegExp(LINK_TAG, "gi");
// Web addresses the model typed itself. A URL is full of dots, so each is swapped for a placeholder while sentences are
// split, then checked: only links the shop published may be typed; every other link comes from a tag. A bare
// "huzaifacollection.pk" counts too: WhatsApp turns it into a link, and an invented one leads a customer astray. So does
// a short link from elsewhere ("linktr.ee/huzaifa", "youtu.be/…", "bit.ly/…"): any dotted name followed by a path.
const TYPED_LINK =
  /\b(?:https?:\/\/|www\.)[^\s<>"'`]+|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|pk|net|org|co|io|me|app|shop|store|site|online|info|biz|xyz|link|page|ly|ee|gl|gg|tv|uk|ae)\b(?:\/[^\s<>"'`]*)?|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/[^\s<>"'`]*/gi;
const LINK_PLACEHOLDER = /⟪link([a-z])⟫/g;
// "Upar bhej diye hain", "sent above 👆": pointing back instead of sending the cards the customer asked to see again.
const POINTS_UP =
  /\b(?:upar|oopar|uper|above|already\s+sent|sent\s+(?:them\s+|it\s+|these\s+)?(?:above|earlier|already|before)|bhej\s+(?:diye|diya|di|chuka|chuki|chuke)|send\s+kar\s+(?:diye|diya|di|chuka|chuki|chuke))\b|👆|☝|اوپر|بھیج\s*(?:دی|دیے|دیا|چکا|چکی|چکے)/iu;
// Leftover brace fragments (bad or half-closed tags like "{{size:P1:M}") are removed whole, never sent.
const BRACES = /\{\{[^{}]*\}{1,2}|\{[^{}]*\}\}|\{\{|\}\}/g;
// Amounts from Shop info are only accepted in sentences about delivery, payment, returns, timings or the address.
const POLICY_CONTEXT =
  /\b(?:deliver\w*|shipping|ship|courier|charges?|fee|free|cod|cash|payment|pay|advance|jazz\s*cash|easypaisa|bank|transfer|returns?|exchange|refund|address|street|block|road|plot|sector|phase|house|market|floor|phone|call|whatsapp|number|timings?|days?|din|hours?)\b|ڈیلیوری|واپسی|ادائیگی|پتہ|فون/iu;

const toAsciiDigits = (value: string) =>
  value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/,/g, "");

// Amounts written in Shop info (a delivery charge, the shop's phone) may be quoted in policy sentences.
// They are never accepted in a sentence that mentions a product or isn't about a policy, so they can't
// pass for a price ("Ye suit Rs 5000 ka hai" is rejected even when 5000 is the free-delivery threshold).
export function amountsIn(text: string): Set<string> {
  return new Set((text.match(/\d[\d,]*/g) ?? []).map(toAsciiDigits).filter((value) => value.length >= 2));
}

// Numbers read back as what they are: the shop's own address ("Plot 1500, Street 7"), an order number the customer
// wrote ("order #1639") or a tracking ID from the team. Only in a sentence about an address, number or order, and never next to money words.
const READ_BACK_CONTEXT =
  /\b(?:address|house|street|block|road|plot|sector|phase|flat|apartment|floor|phone|mobile|number|nambar|contact|gali|makan|mohalla|order|orders|parcel|track\w*|courier|consignment|tcs|leopards?|trax|postex)\b|پتہ|فون|نمبر|مکان|گلی|آرڈر|پارسل|ٹریکنگ/iu;
const MONEY_WORDS = /\b(?:rs|pkr|rupees?|rupay|rupaye|price|prices|qeemat|keemat|charges?|fee|off|discount|advance|payment|pay|total|cod|cash|free)\b|روپے|قیمت|₨/iu;

// Numbers in the shop's own product names ("Levi's 511 Jeans"), each with the words before it there.
type ModelNumbers = ReadonlyMap<string, ReadonlySet<string>>;
const bareWord = (word: string | undefined) => (word ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function modelNumbers(products: Iterable<CatalogItem>): ModelNumbers {
  const found = new Map<string, Set<string>>();
  for (const { name } of products) {
    for (const [, before, number] of name.matchAll(/(?:(\S+)\s+)?(?<!\d)(\d{3,})(?!\d)/g)) found.set(number!, (found.get(number!) ?? new Set()).add(bareWord(before)));
  }
  return found;
}

// "Levi's 511 pasand aayi?", "511 wali": the piece. "Ye 511 ki hai" or "qeemat 511" is still a price.
const ENDS_AS_PRICE = /^\s*(?:ka|ki|ke|mein|main|me)\s+(?:hai|hain|he|hy|ha|mil\w*)\b/i;
function namesModel(sentence: string, at: number, number: string, models: ModelNumbers): boolean {
  const before = models.get(number);
  if (!before) return false;
  const previous = bareWord(sentence.slice(0, at).trim().split(/\s+/).at(-1));
  return Boolean(previous && before.has(previous)) || !(MONEY_WORDS.test(sentence) || ENDS_AS_PRICE.test(sentence.slice(at + number.length)));
}

function inventedAmounts(masked: string, allowed: ReadonlySet<string>, readBack: ReadonlySet<string>, models: ModelNumbers): boolean {
  // Money amounts (with a currency or a discount) may only be the shop's own published numbers.
  const money: string[] = [];
  for (const match of masked.matchAll(CURRENCY_AMOUNT)) money.push(match[1] ?? match[2] ?? "");
  for (const match of masked.matchAll(DISCOUNT)) money.push(match[1] ?? match[2] ?? match[3] ?? "");
  if (money.some((amount) => !allowed.has(toAsciiDigits(amount)))) return true;
  const bare: string[] = [];
  for (const match of masked.matchAll(BARE_NUMBER)) {
    const amount = toAsciiDigits(match[1] ?? "");
    if (amount.length >= 3 && !namesModel(masked, match.index, amount, models)) bare.push(amount);
  }
  return bare.some((amount) => !allowed.has(amount) && !readBack.has(amount));
}

type Violation = "price" | "quantity" | "size" | "tag" | "copied" | "link" | "order" | "pointed_up" | "button";

// "Order place karein ka button dabayein": nobody finds a button that isn't there. The one on a piece's page says WhatsApp;
// a "button down" shirt is a piece.
const NAMES_BUTTON = /(?<![\p{L}\p{N}])(?:butt?ons?(?![\s-]+(?:down|up|front|collar))|batt?an|click\w*|press(?:ed|ing)?|tap(?:ped|ping)?|dab[ae]\w*)(?![\p{L}\p{N}])|بٹن|کلک|دبا(?:ئیں|یں|نا|کر)/iu;

function normalizeForCopyCheck(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function maskTags(sentence: string): string {
  return sentence
    .replace(TAG, (_match, kind: string) => (kind.toLowerCase().startsWith("size") ? " ⟪size⟫ " : " ⟪item⟫ "))
    .replace(LINK_TAG_MASK, " ⟪site⟫ ");
}

// Keeps the clauses of a sentence that state a database fact (a tag) and pass `isClean`, without a dangling
// "lekin"/"but" or comma. Untagged clauses go with the claim: "Ji haan, M size available hai." must not shrink
// to a bare "Ji haan." when M is sold out.
function cleanClauses(sentence: string, isClean: (clause: string) => boolean): string {
  const clauses = sentence.split(CLAUSE_SPLIT).filter((clause) => /\{\{/.test(clause) && isClean(clause));
  if (!clauses.length) return "";
  const text = clauses.join(" ").replace(LEADING_JOINER, "").replace(/[\s,،;]+$/, "").trim();
  const end = sentence.trim().match(/[.!?۔]$/)?.[0] ?? "";
  return /[.!?۔]$/.test(text) ? text : `${text}${end}`;
}

function violations(sentence: string, allowed: ReadonlySet<string>, examples?: string, readBack: ReadonlySet<string> = new Set(), models: ModelNumbers = new Map()): Violation[] {
  const hasProduct = /\{\{\s*product\s*:/i.test(sentence);
  // "Payment ke baad order #1001 dispatch hoga": a number marked like that is no amount.
  const masked = maskTags(sentence).replace(/#\s?(\d{3,7})(?!\d)/g, (marked, number: string) => (readBack.has(number) ? " ⟪order⟫ " : marked));
  const found: Violation[] = [];
  // A shop-published number is fine in a policy sentence, never in a sentence about a product.
  const policyAmounts = hasProduct || !POLICY_CONTEXT.test(masked) ? new Set<string>() : allowed;
  const customerNumbers = hasProduct || !READ_BACK_CONTEXT.test(masked) || MONEY_WORDS.test(masked) ? new Set<string>() : readBack;
  if (inventedAmounts(masked, policyAmounts, customerNumbers, models)) found.push("price");
  if (QUANTITY.test(masked)) found.push("quantity");
  // Questions ("Aapka size M hai ya L?") state nothing.
  if (!/[?؟]\s*$/.test(masked.trim()) && SIZE_CLAIM.test(markSizes(masked))) found.push("size");
  if (/\{\{|\}\}|\{\s*(?:product|size)\s*:/i.test(masked)) found.push("tag");
  // Owner-pasted example chats hold real customers' words: long verbatim copies could leak them.
  const normalized = normalizeForCopyCheck(masked);
  if (examples && normalized.length >= 30 && examples.includes(normalized)) found.push("copied");
  return found;
}

const VIOLATION_MESSAGES: Record<Violation, string> = {
  price: "typed a price, discount or other amount; product prices come only from the product cards",
  quantity: "typed a stock quantity; never say how many are left",
  size: "stated a size's availability without a tag; use {{size:P1:L}} for one size or {{sizes:P1}} for every size in stock, and no words like 'available hai' after them",
  tag: "wrote a broken tag; use exactly {{product:P1}} or {{size:P1:M}}",
  copied: "copied a line from the example chats; write your own words and never repeat other customers' details",
  link: "typed a link or web address; never write links yourself",
  button: 'told them to press a button or option; this chat has none, and the only one on a piece\'s page says "Order size … on WhatsApp". Say that they can write the piece and their size right here instead',
  order: "linked the order page of an item that is sold out or not in the data; use {{order:P1}} only for an item in stock",
  pointed_up:
    "said the items are above or already sent; the customer asked to see them, so put their refs in show_products again (one colour per design) or ask which one they mean by its colour",
};
// With the website's address known, the rewrite is told how to link instead.
const LINK_WITH_SITE =
  "typed a link or web address; never write links yourself: write {{order:P1}} for the page of item P1, {{catalog}} for the website or {{catalog:<category>}} for one category";

// Same reading as markSizes: single letters only in capitals, numbers only as "size 32" / "32 number".
const UPPER_SIZE = /(?<![\p{L}\p{N}'’])(?:[2-5]XL|XXXL|XXL|XL|XXS|XS|S|M|L)(?![\p{L}\p{N}'’])/gu;
const WORD_SIZE = /\bsize\s+(\d{1,2}|xxxl|xxl|xl|xs)\b|\b(\d{1,2}|xxxl|xxl|xl|xs)\s+(?:size|number)\b|\b(extra[\s-]*large|small|medium|large)\b/gi;
const SIZE_WORDS: Record<string, string> = { "extra large": "XL", small: "S", medium: "M", large: "L" };

// The rewrite fixes what it's told precisely: which size was claimed untagged, and the tag to write instead.
function sizeViolationMessage(sentence: string, masked: string): string {
  const ref = sentence.match(/\{\{\s*(?:product|sizes?)\s*:\s*([A-Za-z0-9]+)/i)?.[1]?.toUpperCase() ?? "P1";
  const sizes = new Set<string>();
  // Tagged sizes are masked already, so only the untagged ones are found here.
  for (const match of masked.matchAll(UPPER_SIZE)) sizes.add(match[0]);
  for (const match of masked.matchAll(WORD_SIZE)) {
    const word = match[3]?.toLowerCase().replace(/[\s-]+/g, " ");
    const size = match[1] ?? match[2] ?? (word ? SIZE_WORDS[word] : undefined);
    if (size) sizes.add(size.toUpperCase());
  }
  if (!sizes.size) return VIOLATION_MESSAGES.size;
  const tags = [...sizes].map((size) => `{{size:${ref}:${size}}}`).join(" and ");
  return `stated availability of size ${[...sizes].join(", ")} without a tag: write ${tags} in its place (each becomes a whole clause, e.g. "XL size abhi khatam hai" or "XL size nahi aata"), never "${[...sizes][0]} nahi hai" or "available" yourself`;
}

// A sentence whose only problem is an untagged size claim keeps its clean clauses: "{{size:P1:L}}, lekin XL nahi
// hai." still tells the customer L is in stock instead of losing the whole answer.
const CLAUSE_SPLIT = /(?<=[,،;])\s*|\s+(?=(?:lekin|magar|but|however)\b)/i;
const LEADING_JOINER = /^(?:lekin|magar|but|however|aur|and)\s+/i;

export const MAX_MESSAGES = 3;
const MAX_MESSAGE_CHARS = 700;

// Opens a fact that tells first that the piece is in stock (renderMessage).
const STOCK_FACT = "\u0002";
// `unknown`: the shop has the piece but hasn't recorded its sizes. That it is in stock is certain; the size is neither a
// yes nor a no, and no promise to check. `open`: that size alone, when the words around it tell the rest.
type SizeFacts = Record<"yes" | "no" | "never" | "unknown" | "open", (size: string, name?: string) => string>;
// Plain phrases the model writes around (no emoji: the model adds its own tone, and doubles looked odd).
// The product name is included when the sentence doesn't already name it, so a size fact is never ambiguous.
const sizeLabels: Record<Language, SizeFacts> = {
  en: {
    yes: (s, name) => (name ? `*${name}*: size ${s} is in stock` : `size ${s} is in stock`),
    no: (s, name) => (name ? `*${name}*: size ${s} is sold out right now` : `size ${s} is sold out right now`),
    never: (s, name) => (name ? `*${name}* doesn't come in size ${s}` : `it doesn't come in size ${s}`),
    unknown: (s, name) => `${STOCK_FACT}${name ? `*${name}* is ` : ""}in stock, only size ${s} needs a quick check with our team`,
    open: (s, name) => `${name ? `*${name}*: ` : ""}size ${s} needs a quick check with our team`,
  },
  roman_ur: {
    yes: (s, name) => (name ? `*${name}* mein ${s} size available hai` : `${s} size available hai`),
    no: (s, name) => (name ? `*${name}* mein ${s} size abhi khatam hai` : `${s} size abhi khatam hai`),
    never: (s, name) => (name ? `*${name}* ${s} size mein nahi aata` : `${s} size nahi aata`),
    unknown: (s, name) => `${STOCK_FACT}${name ? `*${name}* ` : ""}stock mein hai, bas ${s} size team se confirm karna hoga`,
    open: (s, name) => `${name ? `*${name}* mein ` : ""}${s} size team se confirm karna hoga`,
  },
  ur: {
    yes: (s, name) => (name ? `*${name}* میں ${s} سائز دستیاب ہے` : `${s} سائز دستیاب ہے`),
    no: (s, name) => (name ? `*${name}* میں ${s} سائز ابھی ختم ہے` : `${s} سائز ابھی ختم ہے`),
    never: (s, name) => (name ? `*${name}* ${s} سائز میں نہیں آتا` : `${s} سائز نہیں آتا`),
    unknown: (s, name) => `${STOCK_FACT}${name ? `*${name}* ` : ""}اسٹاک میں ہے، بس ${s} سائز ٹیم سے کنفرم کرنا ہوگا`,
    open: (s, name) => `${name ? `*${name}* میں ` : ""}${s} سائز ٹیم سے کنفرم کرنا ہوگا`,
  },
};

// `named` is how the product is named in the fact (productName below), or undefined when the sentence names it already.
// `told`: the message says already that it is in stock.
function sizeFact(product: CatalogItem, rawSize: string, language: Language, named: string | undefined, told: boolean): string {
  if (isUnknownSize(rawSize)) return stockSizesFact(product, language, named, told);
  const recordedAs = (label: string) => product.variants.find((candidate) => sizeKey(candidate.size) === sizeKey(label));
  // A child's age is the size that covers it: "8" is 7-8 years.
  const picker = isForKids(product) ? sizePicker(product) : null;
  const byAge = picker ? choiceFor(picker, rawSize)?.label : undefined;
  const variant = recordedAs(rawSize) ?? (byAge ? recordedAs(byAge) : undefined);
  // "7-8 years" as it's written, not "78YEARS".
  const wanted = byAge ?? rawSize.trim();
  const shown = /\d\D+\d|year|month/i.test(wanted) ? wanted : normalizeSize(wanted);
  const last = lastSize(product);
  if (!variant && last) return last.stockQty > 0 ? onlyLeft(last.size, language, named) : sizeLabels[language].no(shown, named);
  const labels = sizeLabels[language];
  if (hasUnknownSizes(product) && !variant?.stockQty) return labels[told ? "open" : "unknown"](variant?.size ?? shown, named);
  if (!variant) return labels.never(shown, named);
  return variant.stockQty > 0 ? labels.yes(variant.size, named) : labels.no(variant.size, named);
}

// What is left is in one size, which was noted for it (catalog/last-piece.ts). In which others it came, nobody knows.
const lastSize = (product: CatalogItem) => product.variants.find(({ last }) => last);
function onlyLeft(size: string, language: Language, named: string | undefined): string {
  if (language === "ur") return `${named ? `*${named}* میں ` : ""}صرف ${size} سائز بچا ہے`;
  if (language === "roman_ur") return `${named ? `*${named}* mein ` : ""}sirf ${size} size bacha hai`;
  return `${named ? `*${named}*: ` : ""}only size ${size} is left`;
}

// {{sizes:P1}}: every size in stock right now, from the database.
function stockSizesFact(product: CatalogItem, language: Language, named: string | undefined, told: boolean): string {
  const sizes = inStockSizes(product);
  const name = named ? `*${named}* ` : "";
  if (!sizes.length && hasUnknownSizes(product)) {
    if (language === "ur") return told ? `${name ? `${name}کا ` : ""}سائز ٹیم سے کنفرم کرنا ہوگا` : `${STOCK_FACT}${name}اسٹاک میں ہے، سائز ٹیم سے کنفرم کرنا ہوگا`;
    if (language === "roman_ur") return told ? `${name ? `${name}ka ` : ""}size team se confirm karna hoga` : `${STOCK_FACT}${name}stock mein hai, size team se confirm karna hoga`;
    return told ? `${named ? `*${named}*: ` : ""}its sizes need a quick check with our team` : `${STOCK_FACT}${name ? `${name}is ` : ""}in stock, but its sizes need a quick check with our team`;
  }
  const join = (and: string) => (sizes.length > 1 ? `${sizes.slice(0, -1).join(", ")} ${and} ${sizes.at(-1)}` : (sizes[0] ?? ""));
  if (language === "ur") return sizes.length ? `${name ? `${name}میں ` : ""}${join("اور")} سائز دستیاب ${sizes.length > 1 ? "ہیں" : "ہے"}` : `${name}ابھی ہر سائز میں ختم ہے`;
  if (language === "roman_ur") return sizes.length ? `${name ? `${name}mein ` : ""}${join("aur")} size available ${sizes.length > 1 ? "hain" : "hai"}` : `${name}abhi har size mein khatam hai`;
  return sizes.length ? `${name ? `${name}comes in ` : "in stock in "}${sizes.length > 1 ? "sizes" : "size"} ${join("and")}` : `${name ? `${name}is ` : ""}sold out in every size right now`;
}

// The way to order a piece: its page on the website, where one button sends the order into this chat
// (storefront/chat.ts). The size is named only when it's recorded as in stock; one the team still has to check is just
// picked on the page.
export function orderLine(product: CatalogItem, language: Language, siteUrl: string, size?: SizeChoice): string {
  const url = productUrl(siteUrl, product.sku, size?.value);
  // Nothing to order; the page shows its colours and what else there is.
  if (!isInStock(product)) return url;
  if (size && size.state !== "check") return `${{ en: `Order size ${size.label}`, roman_ur: `${size.label} size order karein`, ur: `${size.label} سائز آرڈر کریں` }[language]}: ${url}`;
  if (sizePicker(product)) return `${{ en: "Pick your size and order", roman_ur: "Size chunein aur order karein", ur: "سائز چنیں اور آرڈر کریں" }[language]}: ${url}`;
  return `${{ en: "Order here", roman_ur: "Yahan se order karein", ur: "یہاں سے آرڈر کریں" }[language]}: ${url}`;
}

export type CaptionExtras = {
  // The design's other colours in stock (catalog/styles.ts), named on its one card.
  otherColours?: readonly string[];
  // The size this customer takes in it.
  size?: SizeChoice;
  // The website's address: the card ends with the way to order it there (orderLine).
  siteUrl?: string;
};

const noSizesRecorded = (product: CatalogItem) => !inStockSizes(product).length && hasUnknownSizes(product);

const isForKids = (product: CatalogItem) => traitsOf(product).age === "kids";

function sizesLine(product: CatalogItem, language: Language, size: SizeChoice | undefined): string {
  if (noSizesRecorded(product)) {
    const inStock = { en: "In stock.", roman_ur: "Stock mein hai.", ur: "اسٹاک میں ہے۔" }[language];
    if (size) return `${inStock} ${{ en: `Size ${size.label}: we'll check it for you`, roman_ur: `Size ${size.label}: hum check karenge`, ur: `سائز ${size.label}: ہم چیک کریں گے` }[language]}`;
    const ask = isForKids(product)
      ? { en: "Sizes: tell us the child's age and we'll check", roman_ur: "Sizes: bachay ki age batayein, hum check karenge", ur: "سائز: بچے کی عمر بتائیں، ہم چیک کریں گے" }
      : { en: "Sizes: tell us yours and we'll check", roman_ur: "Sizes: apna size batayein, hum check karenge", ur: "سائز: اپنا سائز بتائیں، ہم چیک کریں گے" };
    return `${inStock} ${ask[language]}`;
  }
  const sizes = inStockSizes(product);
  if (!sizes.length) return { en: "Currently out of stock", roman_ur: "Filhal stock mein nahi", ur: "فی الحال دستیاب نہیں" }[language];
  return `${{ en: "Sizes", roman_ur: "Sizes", ur: "سائز" }[language]}: ${sizes.join(", ")}`;
}

// A card's caption: the name with its colour, so colours of one design never look like the same piece, then price and
// sizes from the database, the other colours, and the way to order it. `below`: what a list says once, below its cards.
export function productCaption(product: CatalogItem, language: Language, extras: CaptionExtras = {}, below: { sizes?: boolean; order?: boolean } = {}): string {
  const { otherColours, size, siteUrl } = extras;
  const [price, colours] = { en: ["Price", "Also in"], roman_ur: ["Qeemat", "Aur colours"], ur: ["قیمت", "دوسرے رنگ"] }[language];
  return [
    `*${productLabel(product)}*`,
    `${price}: ${formatPrice(product.pricePkr)}`,
    below.sizes ? "" : sizesLine(product, language, size),
    otherColours?.length ? `${colours}: ${otherColours.join(", ")}` : "",
    siteUrl ? (below.order ? productUrl(siteUrl, product.sku, size?.value) : orderLine(product, language, siteUrl, size)) : "",
  ]
    .filter(Boolean)
    .join("\n");
}

// The line below a list. `links`: every piece's page is in it, to pick a size on or ("plain") just to order.
// `check`: none of them has its sizes recorded, so this line tells that they are all in stock. `ask`: the reply itself says
// nothing about the size. `kids`: all are for children, whose size is their age.
function belowList(language: Language, below: { links?: "size" | "plain"; size?: string; check: boolean; ask: boolean; kids: boolean }): string {
  const inStock = below.check ? { en: "All in stock.", roman_ur: "Ye sab stock mein hain.", ur: "یہ سب اسٹاک میں ہیں۔" }[language] : "";
  return [inStock, howToOrder(language, below)].filter(Boolean).join(" ");
}

function howToOrder(language: Language, { links, size, check, ask, kids }: Parameters<typeof belowList>[1]): string {
  if (links && size) {
    return check
      ? { en: `Open a link to order it in size ${size}, we'll check the size.`, roman_ur: `Link khol kar ${size} size mein order karein, size hum check kar lenge.`, ur: `لنک کھول کر ${size} سائز میں آرڈر کریں، سائز ہم چیک کر لیں گے۔` }[language]
      : { en: `Open a link to order it in size ${size}.`, roman_ur: `Link khol kar ${size} size mein order karein.`, ur: `لنک کھول کر ${size} سائز میں آرڈر کریں۔` }[language];
  }
  if (links === "plain") return { en: "Open a link to order it.", roman_ur: "Link khol kar order karein.", ur: "لنک کھول کر آرڈر کریں۔" }[language];
  if (links && check && ask) {
    if (kids) {
      return { en: "Tell us the child's age here, or open a link to pick the size and order.", roman_ur: "Bachay ki age yahan bata dein, ya link khol kar size chunein aur order karein.", ur: "بچے کی عمر یہاں بتا دیں، یا لنک کھول کر سائز چنیں اور آرڈر کریں۔" }[language];
    }
    return { en: "Tell us your size here, or open a link to pick it and order.", roman_ur: "Apna size yahan bata dein, ya link khol kar chunein aur order karein.", ur: "اپنا سائز یہاں بتا دیں، یا لنک کھول کر چنیں اور آرڈر کریں۔" }[language];
  }
  if (links) return { en: "Open a link to pick your size and order.", roman_ur: "Link khol kar size chunein aur order karein.", ur: "لنک کھول کر سائز چنیں اور آرڈر کریں۔" }[language];
  if (!check || !ask) return "";
  if (kids && !size) return { en: "Tell us the child's age and we'll check the size.", roman_ur: "Bachay ki age bata dein, hum size check kar lenge.", ur: "بچے کی عمر بتا دیں، ہم سائز چیک کر لیں گے۔" }[language];
  return size
    ? { en: `We'll check size ${size} for you.`, roman_ur: `${size} size hum check kar lenge.`, ur: `${size} سائز ہم چیک کر لیں گے۔` }[language]
    : { en: "Tell us your size and we'll check it.", roman_ur: "Apna size bata dein, hum check kar lenge.", ur: "اپنا سائز بتا دیں، ہم چیک کر لیں گے۔" }[language];
}

// The pieces without a photo, in one text (memory.ts readCards reads it back). `numbered` when they are all the reply
// shows, so "2" names the second. What is the same for each of them stands once, below them.
function cardList(cards: readonly { product: CatalogItem; extras: CaptionExtras }[], language: Language, options: { numbered: boolean; ask: boolean }): string {
  const [first, ...others] = cards;
  if (!others.length) return productCaption(first!.product, language, first!.extras);
  const oneSize = others.every(({ extras }) => extras.size?.label === first!.extras.size?.label);
  const check = cards.every(({ product }) => noSizesRecorded(product));
  const ways = new Set(cards.map(({ product, extras }) => (extras.siteUrl && isInStock(product) ? (sizePicker(product) ? "size" : "plain") : undefined)));
  const links = oneSize && ways.size === 1 ? [...ways][0] : undefined;
  const line = belowList(language, { links, size: oneSize ? first!.extras.size?.label : undefined, check: oneSize && check, ask: options.ask, kids: cards.every(({ product }) => isForKids(product)) });
  const below = { sizes: oneSize && check, order: Boolean(links) };
  const captions = cards.map(({ product, extras }, index) => `${options.numbered ? `${index + 1}. ` : ""}${productCaption(product, language, extras, below)}`);
  return [...captions, line].filter(Boolean).join("\n\n");
}

export type ComposeInput = {
  draft: DraftReply;
  chatId: string;
  refs: ProductRefs;
  // Fresh rows for this turn, keyed by product id. Anything not here is not shown.
  products: Map<string, CatalogItem>;
  publicUrl: (storagePath: string) => string;
  // Numbers the shop itself published in its policies (Shop info); quoting them is not inventing a price.
  allowedAmounts?: ReadonlySet<string>;
  // Numbers that may be read back as what they are, never as money: the shop's address and "about" numbers, and order
  // numbers the customer wrote (agent.ts).
  readBackNumbers?: ReadonlySet<string>;
  // The owner's pasted example chats: long lines copied from them are rejected (they hold real customers' words).
  exampleChats?: string;
  // Products whose card went out in the bot's last replies (memory.ts recentCardProductIds). Sent again only when
  // the customer asks for it (photo, price, details), so someone who said no isn't shown the same item every turn.
  recentCards?: ReadonlySet<string>;
  customerText?: string;
  // The catalog website's address, without a trailing slash: cards end with the way to order, and {{order}} and
  // {{catalog}} tags become links. Without it nothing links anywhere, and those tags are left out.
  siteUrl?: string;
  // The size this customer takes in a piece, when it's known and the piece may come in it: links to its page have it
  // picked already.
  sizeFor?: (product: CatalogItem) => SizeChoice | undefined;
  // Links the shop published itself (in Shop info): the only ones the model may type.
  allowedLinks?: ReadonlySet<string>;
  // Colours of one design (catalog/styles.ts): one card per design, naming its other colours.
  styles?: StyleIndex;
  // The customer asks to see what was shown already ("yehi dikha do"): the cards go again, and pointing up is wrong.
  resend?: boolean;
  // Products the customer named by their code (the website's chat button): each gets its own card, even one sent
  // moments ago and even another colour of a design already carded, since they asked for exactly that piece.
  requested?: ReadonlySet<string>;
  // Products the customer asked for themselves: by code or name, a confident match for their photo, or the piece under
  // discussion. Only these get a card while sold out (its caption says so); any other sold-out piece is never offered.
  askedFor?: ReadonlySet<string>;
  // The model wrote it, not code: then it names no button or option to press.
  byModel?: boolean;
};

// The customer asks to see a product (again): its photo, price or details.
const ASKS_TO_SEE =
  /\b(?:pics?|pictures?|photos?|images?|tasveer\w*|tasweer\w*|dikha\w*|dekha\w*|show|send|bhej\w*|check|chk|price|prices|qeemat|keemat|kitne|kitna|kitni|kitnay|how\s+much|daam|rate|cost|details?|dobara|again|wapis|wapas)\b|تصویر|دکھا|قیمت|کتنے/iu;

export function asksToSeeProduct(text: string): boolean {
  return ASKS_TO_SEE.test(text);
}

// "Yehi dikha do", "inko dobara bhejo", "show me these", "send them again": the items just shown, again. The words must
// say "these" or "again": a bare "show me" or "send more pics" asks for something new.
// (Whether anything was shown, and whether the message names new products instead, is for the caller to check.)
const SEE_VERB = String.raw`(?:dikha\w*|dekha\w*|dikhay\w*|dikhae\w*|dikhai\w*|bhej\w*|bhij\w*|send|show|see|view|pics?|pictures?|photos?|images?|tasveer\w*|tasweer\w*)`;
const THESE = String.raw`(?:ye|yeh|yehi|yahi|yhi|yh|inhe|inhein|inko|inka|inki|in|unhe|unko|wo|woh|wohi|wahi|these|those|them|they|it|this|that|same)`;
const AGAIN = String.raw`(?:dobara|dubara|dubaara|phir\s+se|phr\s+se|again|once\s+more|ek\s+baa?r\s+aur)`;
const URDU_AGAIN = String.raw`دوبارہ|پھر\s*سے|ایک\s*بار\s*اور`;
const SEE_AGAIN = new RegExp(
  String.raw`\b${THESE}\b(?:\s+\S+){0,3}?\s+${SEE_VERB}\b|\b${SEE_VERB}\b(?:\s+\S+){0,3}?\s+\b${THESE}\b|\b${AGAIN}\b|(?:یہی|یہ|انہیں|ان\s*کو|وہی)\s*(?:\S+\s+){0,2}?(?:دکھا|بھیج)|${URDU_AGAIN}`,
  "iu",
);
// A message that only asks for photos ("pics bhejo", "pic bhej do", "send pics"), right after the cards, means theirs.
const PHOTOS_ONLY = new RegExp(
  String.raw`^\s*(?:(?:send|show|bhej\w*|dikha\w*)\s+(?:me\s+)?(?:the\s+)?)?(?:pics?|pictures?|photos?|images?|tasveer\w*|tasweer\w*)(?:\s+(?:bhej\w*|send|dikha\w*|do|de|dein|dena|dijiye|kar\w*|kr\w*|please|plz|pls|na|ji))*\s*[?!.]*\s*$`,
  "iu",
);
// "Once more", "ek baar aur" say again, though "more" and "aur" on their own ask for something new.
const ONCE_MORE = /\bonce\s+more\b|\bek\s+baa?r\s+aur\b|ایک\s*بار\s*اور/giu;
// "Ye nahi, kuch aur dikhao" wants something else; so do more or new pieces ("aur dikhao", "send more pics", "naye
// designs"), the website or catalog, a size chart, or a photo of it worn. Sending the same cards answers none of them.
const SOMETHING_ELSE =
  /\b(?:aur|more|zyada|zyaada|ziada|ziyada|others?|another|else|different|dusr\w*|doosr\w*|ilawa|alawa|siwa|nay[aei]|new|latest|website|web\s*site|site|catalog|catalogue|size\s*(?:chart|guide)|model|pehn\w*|pehen\w*|wearing|worn)\b|اور|زیادہ|نئ|ویب\s*سائٹ|کیٹلاگ|سائز\s*چارٹ|دوسر/iu;
// Asking for a link isn't asking for the cards again either, though a card just sent may answer "iska link bhejo": it
// ends with the piece's page.
const LINK = /\blinks?\b|لنک/iu;

export function asksForSomethingElse(text: string): boolean {
  return SOMETHING_ELSE.test(text.replace(ONCE_MORE, " "));
}

export function asksToSeeAgain(text: string): boolean {
  return (SEE_AGAIN.test(text) || PHOTOS_ONLY.test(text)) && !LINK.test(text) && !asksForSomethingElse(text);
}

// The words say "again" ("dobara", "phir se", "send them again"): the cards that went out, not a list of names. Right
// after a suggestion list, "inki pics bhejo" asks for the pieces it named; "inko dobara bhejo" for the cards above it.
const AGAIN_WORDS = new RegExp(String.raw`\b${AGAIN}\b|${URDU_AGAIN}`, "iu");

export function asksAgain(text: string): boolean {
  return AGAIN_WORDS.test(text);
}

export type ComposeResult = {
  actions: OutboundAction[];
  // Rule breaks worth one rewrite by the model (empty when the draft was clean).
  issues: string[];
  shownProductIds: string[];
  // The product cards among `actions` (photo cards, and the message that lists products without a photo).
  cardActionIds: string[];
  // Website links the reply's text carries ({{catalog}} and {{order}} tags).
  links: string[];
  // Products the reply's text names ({{product}} and size tags), in order: the suggestions after it leave them out.
  namedProductIds: string[];
  // Those of which it says whether they, or a size, can be had (size tags).
  stockToldIds: string[];
};

// A sentence ends at a line break, an Urdu full stop, or ".", "!" or "?" before a space: a dot inside a word ("4.5",
// "linktr.ee") ends nothing, so a sentence is never cut inside an address the link check didn't know.
export const SENTENCE_SPLIT = /(?<=[.!?])\s+|(?<=[۔\n])\s*/;

// Marks where a rendered size fact ends. The fact is a whole clause ("M size abhi khatam hai"); models often
// add their own predicate after the tag ("{{size:P1:M}} nahi hai", "… available hai", "… is available"),
// which would garble it or contradict the database. That predicate is dropped; the database's fact stands.
const FACT_END = "\u0001";
// Same line only ([ \t], never a line break): the next line is the model's next sentence or fact.
const AVAILABLE_WORD = String.raw`(?:available|in[ \t]+stock|stock[ \t]+(?:mein|me|main)|khatam|sold[ \t]+out|mojood|maujood|mil[ \t]+jay?e?[ \t]?ga)`;
const PREDICATE_AFTER_FACT = new RegExp(
  String.raw`${FACT_END}(?:` +
    // English: "is available", "are not in stock"
    String.raw`[ \t]*(?:is|are)[ \t]+(?:not[ \t]+)?(?:available|in[ \t]+stock|sold[ \t]+out)(?![\p{L}\p{N}])` +
    // Urdu: "دستیاب ہے", "نہیں ہے"
    String.raw`|[ \t]*(?:دستیاب[ \t]*|موجود[ \t]*|اسٹاک[ \t]+میں[ \t]*)?(?:نہیں[ \t]*)?(?:ہے|ہیں)(?!\p{L})` +
    // Roman Urdu with a copula: "hai", "nahi hai", "bhi available hai"
    String.raw`|[ \t]*(?:(?:size|abhi|bhi|to|toh)[ \t]+)*(?:${AVAILABLE_WORD}[ \t]*)?(?:(?:nahi|nhi)[ \t]*)?(?:hai|hain|he|hy)(?![\p{L}\p{N}])` +
    // ...or without one: "available", "bhi mil jayega", "nahi"
    String.raw`|[ \t]*(?:(?:abhi|bhi|to|toh)[ \t]+)*${AVAILABLE_WORD}(?:[ \t]+(?:nahi|nhi))?(?![\p{L}\p{N}])` +
    String.raw`|[ \t]+(?:nahi|nhi)(?![\p{L}\p{N}])` +
    ")?",
  "giu",
);

// "L size team se confirm karna hoga, team se confirm karna hoga": words of the model that the fact before them says.
const REPEATED_CLAUSE = new RegExp(String.raw`(?<![\p{L}\p{N}])((?:[\p{L}\p{N}']+[ \t]+){2,8}[\p{L}\p{N}']+)${FACT_END}[ \t]*[,،]?[ \t]*\1(?![\p{L}\p{N}])`, "giu");

// "{{product:P1}} mein {{size:P1:L}}", "is mein {{size:P1:L}}": written for "L size available hai". A fact that opens with
// "stock mein hai" stands without it.
const MEIN_BEFORE_STOCK = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:(?:(?:is|iss|us)[ \t]*)?(?:mein|me|main)|(?:اس[ \t]*)?میں)[ \t]*${STOCK_FACT}`, "giu");
// The model says itself that a piece is in stock ("Ji, ye stock mein hai!"): the fact after it only adds the size.
const SAYS_IN_STOCK =
  /(?<![\p{L}\p{N}])(?<!(?:not|out\s+of)\s+)(?:in\s+stock|stock\s+(?:mein|me|main)|available(?!\s+(?:sizes?|colou?rs?))|mojood|maujood|اسٹاک\s+میں|دستیاب|موجود)(?![\p{L}\p{N}])(?!\s+(?:nahi|nhi|nahin|nai|نہیں))/iu;

// Typed links swapped for placeholders (letters, so no number check sees their digits), and back.
function protectLinks(text: string): { text: string; links: string[] } {
  const links: string[] = [];
  const guarded = text.replace(TYPED_LINK, (match: string) => {
    if (links.length >= 26) return match;
    // Punctuation after an address ends the sentence; it isn't part of the link.
    const url = match.replace(/[.,!?;:)\]}'"]+$/u, "");
    links.push(url);
    return `⟪link${String.fromCharCode(96 + links.length)}⟫${match.slice(url.length)}`;
  });
  return { text: guarded, links };
}

const restoreLinks = (text: string, links: readonly string[]) => text.replace(LINK_PLACEHOLDER, (_match, letter: string) => links[letter.charCodeAt(0) - 97] ?? "");
const linksInSentence = (sentence: string, links: readonly string[]) => [...sentence.matchAll(LINK_PLACEHOLDER)].map((match) => links[match[1]!.charCodeAt(0) - 97] ?? "");

// The same address however it's written ("https://www.x.pk/" and "x.pk").
const linkKey = (url: string) => url.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");

// Links written in the shop's own texts (Shop info): quoting one is not inventing it.
export function publishedLinks(text: string): Set<string> {
  return new Set([...text.matchAll(TYPED_LINK)].map((match) => linkKey(match[0].replace(/[.,!?;:)\]}'"]+$/u, ""))));
}

// A sentence with its {{catalog}} and {{order}} clauses taken out, for replies without a website address. A clause that
// only leads to the link ("poora catalog yahan dekhein: {{catalog}}") goes with it.
function withoutLinkTags(sentence: string, drops: (clause: string) => boolean = (clause) => HAS_LINK_TAG.test(clause)): string {
  if (!drops(sentence)) return sentence;
  const clauses = sentence.split(CLAUSE_SPLIT).filter((clause) => !drops(clause));
  if (!clauses.length) return "";
  const text = clauses.join(" ").replace(LEADING_JOINER, "").replace(/[\s,،;:]+$/u, "").trim();
  const end = sentence.trim().match(/[.!?۔]$/)?.[0] ?? "";
  return !text || /[.!?۔]$/.test(text) ? text : `${text}${end}`;
}

// The messages without the parts that send the customer to a piece's page to order it.
export function withoutOrderLinks(messages: readonly string[]): string[] {
  const linksOrder = (clause: string) => [...clause.matchAll(ORDER_TAG)].length > 0;
  return messages
    .map((message) =>
      message
        .split(SENTENCE_SPLIT)
        .map((piece) => withoutLinkTags(piece, linksOrder).trim())
        .filter(Boolean)
        .join(" "),
    )
    .filter(Boolean);
}

type RenderContext = {
  // How a product is named in text: with its colour when another product has the same name.
  nameOf: (product: CatalogItem) => string;
  // Whether product cards go out with this reply, and which.
  cardsSent: boolean;
  carded: ReadonlySet<string>;
  // Live categories, for {{catalog:<category>}}.
  categories: readonly string[];
  models: ModelNumbers;
  // Website links put into the text, for the result.
  links: Set<string>;
  // Products named in the text, and those whose stock or sizes it tells, for the result.
  named: Set<string>;
  stockTold: Set<string>;
};

// "{{size:P1:L}}, aur {{sizes:P1}}" of a piece without recorded sizes would say twice that the team checks them, and of
// one with a single size left, twice which one that is.
const SIZES_TAG = /[\s,،;]*(?:(?<![\p{L}\p{N}])(?:lekin|magar|but|and|aur|لیکن|مگر|اور)(?:\s+it['’]s)?\s+)?\{\{\s*sizes\s*:\s*([A-Za-z0-9]+)\s*\}\}/giu;
function withoutRepeatedCheck(text: string, input: ComposeInput): string {
  const asked = new Set([...text.matchAll(TAG)].filter((match) => match[1]!.toLowerCase() === "size").map((match) => match[2]!.toUpperCase()));
  const repeated = (ref: string) => {
    const product = input.refs.byRef.get(ref.toUpperCase());
    return asked.has(ref.toUpperCase()) && Boolean(product && (lastSize(product) || (hasUnknownSizes(product) && !inStockSizes(product).length)));
  };
  return text.replace(SIZES_TAG, (match: string, ref: string) => (repeated(ref) ? "" : match)).replace(/^[\s,،;]+(?=\{\{)/u, "");
}

// "@Ji, team check karegi": the model sometimes opens with a stray @, which WhatsApp shows as is. A handle stays.
const STRAY_AT = /^\s*@(?=(?:ji|jee|haan|ok|okay|sure|yes|no|sorry|great|hello|hi|salam|assalam|walaikum|theek|bilkul|aap|ye|yeh)(?![\p{L}\p{N}_.]))/iu;

function renderMessage(written: string, input: ComposeInput, issues: Set<string>, sanitize: boolean, context: RenderContext): string {
  const text = written.replace(STRAY_AT, "");
  const allowed = input.allowedAmounts ?? new Set<string>();
  const examples = input.exampleChats ? normalizeForCopyCheck(input.exampleChats) : undefined;
  const { siteUrl } = input;
  const orderable = (ref: string) => {
    const product = input.refs.byRef.get(ref.toUpperCase());
    const fresh = product && input.products.get(product.id);
    return fresh && isInStock(fresh) ? fresh : undefined;
  };
  const repeatsCard = (clause: string) => [...clause.matchAll(ORDER_TAG)].some((match) => context.carded.has(input.refs.byRef.get(match[1]!.toUpperCase())?.id ?? ""));
  const guarded = protectLinks(text);
  // Checked sentence by sentence on the raw model text, so a bad sentence can be dropped on its own.
  const kept: string[] = [];
  for (const piece of guarded.text.split(SENTENCE_SPLIT)) {
    // Without the website's address there's nothing to link to: the link tag's clause goes quietly. So does the order
    // link of a piece whose card goes out with this reply: the card ends with it.
    const sentence = siteUrl ? withoutLinkTags(piece, repeatsCard) : withoutLinkTags(piece);
    if (!sentence.trim()) continue;
    const found = violations(sentence, allowed, examples, input.readBackNumbers, context.models);
    if (linksInSentence(sentence, guarded.links).some((url) => !input.allowedLinks?.has(linkKey(url)))) found.push("link");
    if ([...sentence.matchAll(ORDER_TAG)].some((match) => !orderable(match[1]!))) found.push("order");
    if (input.resend && !context.cardsSent && POINTS_UP.test(sentence)) found.push("pointed_up");
    if (input.byModel && NAMES_BUTTON.test(sentence) && !/whats\s?app/i.test(sentence)) found.push("button");
    // Quoting the sentence tells the rewrite exactly what to fix.
    for (const violation of found) {
      const message =
        violation === "size" ? sizeViolationMessage(sentence, maskTags(sentence)) : violation === "link" && siteUrl ? LINK_WITH_SITE : VIOLATION_MESSAGES[violation];
      issues.add(`${message} (in "${restoreLinks(sentence, guarded.links).trim().slice(0, 90)}")`);
    }
    if (!found.length || !sanitize) kept.push(sentence);
    else if (found.every((violation) => violation === "size")) {
      const clean = cleanClauses(sentence, (clause) => violations(clause, allowed, examples, input.readBackNumbers, context.models).length === 0);
      if (clean) kept.push(clean);
    }
  }
  const raw = withoutRepeatedCheck(restoreLinks(kept.join(" "), guarded.links), input);

  const named = new Set<string>();
  for (const match of raw.matchAll(TAG)) {
    const product = input.refs.byRef.get(match[2]!.toUpperCase());
    // Typed out in full instead of tagged: the fact doesn't name it a second time.
    const typed = product && product.name.trim().includes(" ") && raw.toLowerCase().includes(product.name.trim().toLowerCase());
    if (match[1]!.toLowerCase() === "product" || typed) named.add(match[2]!.toUpperCase());
  }
  const severalPieces = new Set([...raw.matchAll(TAG)].map((match) => match[2]!.toUpperCase())).size > 1;
  // Whether the message, or of several pieces the sentence with this tag, says already that the piece is in stock.
  const inStockSaid = (offset: number) => {
    const around = severalPieces ? `${raw.slice(0, offset).split(SENTENCE_SPLIT).at(-1)}${raw.slice(offset).split(SENTENCE_SPLIT)[0]}` : raw;
    return SAYS_IN_STOCK.test(around.replace(TAG, " "));
  };
  const stockTold = new Set<string>();
  const withFacts = raw.replace(TAG, (match: string, kind: string, ref: string, size: string | undefined, offset: number) => {
    const product = input.refs.byRef.get(ref.toUpperCase());
    const fresh = product ? input.products.get(product.id) : undefined;
    if (!fresh) {
      issues.add(`unknown product ref ${ref}`);
      return "";
    }
    context.named.add(fresh.id);
    if (kind.toLowerCase().startsWith("size")) {
      const withName = !named.has(ref.toUpperCase());
      // Named once per message: "*Ruby Kurta* mein M size khatam hai, lekin S size available hai".
      named.add(ref.toUpperCase());
      const name = withName ? context.nameOf(fresh) : undefined;
      const told = stockTold.has(fresh.id) || inStockSaid(offset);
      let fact: string;
      if (kind.toLowerCase() === "sizes") fact = stockSizesFact(fresh, input.draft.language, name, told);
      else if (size) fact = sizeFact(fresh, size, input.draft.language, name, told);
      else {
        issues.add(`size tag for ${ref} without a size`);
        return `*${context.nameOf(fresh)}*`;
      }
      stockTold.add(fresh.id);
      context.stockTold.add(fresh.id);
      // "Size L is in stock", where it opens the sentence.
      if (/(?:^|[.!?\n])[\s*_]*$/.test(raw.slice(0, offset))) fact = fact.replace(/^(\u0002?)(\p{Ll})/u, (_start, mark: string, letter: string) => `${mark}${letter.toUpperCase()}`);
      // Models often run straight on after the fact ("...available hai Team aap se..."): end the sentence for them.
      const after = raw.slice(offset + match.length);
      if (/^\s+\p{Lu}/u.test(after) && !/^\s+(?:hai|hain|available)(?![\p{L}\p{N}])/iu.test(after)) return `${fact}.`;
      return `${fact}${FACT_END}`;
    }
    return `*${context.nameOf(fresh)}*`;
  });
  // The sentence went on after the link: the rest starts on the next line, so nothing sticks to the address.
  const placed = (url: string, punctuation: string | undefined, after: string) => {
    context.links.add(url);
    return punctuation && after.trim() ? `${url}\n` : url;
  };
  const rendered = siteUrl
    ? withFacts
        .replace(CATALOG_TAG, (match: string, category: string | undefined, punctuation: string | undefined, offset: number, whole: string) => {
          const live = category?.trim() ? liveCategory(category, context.categories) : undefined;
          return placed(live ? categoryUrl(siteUrl, live) : catalogUrl(siteUrl), punctuation, whole.slice(offset + match.length));
        })
        .replace(ORDER_TAG, (match: string, ref: string, size: string | undefined, punctuation: string | undefined, offset: number, whole: string) => {
          const product = orderable(ref);
          if (!product) return "";
          context.named.add(product.id);
          const picker = size?.trim() ? sizePicker(product) : null;
          const choice = picker ? choiceFor(picker, size!) : undefined;
          const wanted = choice && choice.state !== "gone" ? choice : input.sizeFor?.(product);
          return placed(productUrl(siteUrl, product.sku, wanted?.value), punctuation, whole.slice(offset + match.length));
        })
    : withFacts;
  if (/\{\{|\}\}/.test(rendered)) issues.add("malformed tag");
  return rendered
    .replace(REPEATED_CLAUSE, "$1")
    .replace(PREDICATE_AFTER_FACT, "")
    .replace(MEIN_BEFORE_STOCK, STOCK_FACT)
    .replace(/(^|[.!?\n]\s*)\u0002(\p{Ll})/gu, (_start, before: string, letter: string) => `${before}${letter.toUpperCase()}`)
    .replaceAll(STOCK_FACT, "")
    .replace(BRACES, "")
    // Sentences are rejoined with spaces; a line break keeps no space around it.
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.!?۔])/g, "$1")
    .trim();
}

// Kept for callers that only need the sanitizing step.
export function stripInventedFacts(text: string, allowedAmounts?: ReadonlySet<string>): string {
  return text
    .split(SENTENCE_SPLIT)
    .filter((sentence) => violations(sentence, allowedAmounts ?? new Set()).length === 0)
    .join(" ")
    .replace(BRACES, "")
    .trim();
}

// A sentence that only points at the cards below it ("Here it is", "Ji, ye raha", "Kya ye wala hai?"): without a card
// below, it promises one.
const POINTER_ONLY = new RegExp(
  String.raw`^(?:(?:ji|jee|sure|ok|okay|yes|haan|han|bilkul)(?:\s+zaroor)?[\s,!.]*)?(?:here\s+(?:it\s+is|they\s+are|you\s+go)(?:\s+again)?|here'?s\s+what\s+we\s+have|is\s+it\s+this\s+one|this\s+looks\s+like\s+what\s+you\s+mean|(?:ye|yeh)\s+(?:dobara\s+)?(?:dekh\w*|rah[aie])|dekh(?:ein|en|iye|o|lein)|kya\s+(?:ye|yeh)\s+wal[ai]\s+hai|shayad\s+aap\s+(?:ye|yeh)\s+dhoo?n?dh?\s+rah[ei]\s+hain)[\s.!?]*$` +
    String.raw`|^(?:جی[\s،,]*(?:ضرور[\s،,]*)?)?(?:یہ\s*(?:دوبارہ\s*)?(?:دیکھ\p{L}*|رہا|رہی|رہے)|کیا\s*یہ\s*والا\s*ہے|شاید\s*آپ\s*یہ\s*ڈھونڈ\s*رہے\s*ہیں)[\s.!?؟۔]*$`,
  "iu",
);

// The words of a reply whose cards were held back: no arrow pointing at them, and no sentence that only pointed.
function withoutPointers(message: string): string {
  return message
    .replace(/[ \t]*👇/gu, "")
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=[.!?۔])\s+/)
        .filter((sentence) => !POINTER_ONLY.test(sentence.trim()))
        .join(" ")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");
}

// "Ye dekhein 👇 Kaunsa size chahiye?": the words up to the arrow, and the ones behind it.
const BEHIND_THE_ARROW = /^([\s\S]*\p{L}[\s\S]*👇)\s*(\S+\s+\S[\s\S]*)$/u;
// "Here are some hoodies. Which one do you like?": pointing in words only, and what comes behind that sentence.
const SAYS_LOOK = "(?:\\b(?:here(?:'s|\\s+is|\\s+are|\\s+you\\s+go)|(?:have|take)\\s+a\\s+look|(?:ye|yeh|inhein?)\\s+(?:[^\\s.!?,]+\\s+){0,4}?(?:dekh(?:ein|en|iye|iyay|\\s+l\\w+)|hain)|ye\\s+rah[aei])\\b|دیکھیں|دیکھ\\s*لیں|یہ\\s*رہ)";
const POINTS_IN_WORDS = new RegExp(SAYS_LOOK, "iu");
// "Ji bilkul, ye dekhein 👇", "Here are some hoodies:": words that have to have pieces below them. Not "ye stock mein hain",
// nor a line with a link of its own.
const PROMISES_CARDS = /👇|\b(?:ye|yeh|inhein?)\s+(?:[^\s.!?,]+\s+){0,4}?dekh(?:ein|en|iye|iyay|\s+l\w+)\b|\bhere\s+(?:are|is|you\s+go)\b|یہ\s*(?:\S+\s+){0,4}?(?:دیکھیں|دیکھ\s*لیں)/iu;
const promises = (words: string) => PROMISES_CARDS.test(words) && !/\{\{|https?:/.test(words);
export const promisesCards = (messages: readonly string[]): boolean => messages.some(promises);
export const withoutPromises = (message: string): string => message.split(SENTENCE_SPLIT).filter((sentence) => !promises(sentence)).join(" ").trim();

// The dots of "S. Oliver" and "N.s.r" end no sentence.
const BEHIND_THE_SENTENCE = new RegExp(`^([\\s\\S]*?${SAYS_LOOK}[^\\n]*?(?:(?<=[\\p{L}\\p{N}*)]{2})[.!?۔]+|\\n))\\s+(\\S[\\s\\S]*)$`, "iu");

export function composeReply(input: ComposeInput, options: { sanitize?: boolean } = {}): ComposeResult {
  const issues = new Set<string>();
  const { draft } = input;
  if (draft.messages.length > MAX_MESSAGES) issues.add(`more than ${MAX_MESSAGES} messages`);

  // The same card again and again reads like a broken bot; it's sent again only when asked for: its photo, price or
  // details, the cards again ("yehi dikha do"), or the piece by its code. "Show me more" or "send the website" asks
  // for something new, so cards just sent stay held back. A reply left with nothing at all keeps them.
  const customerText = input.customerText ?? "";
  const repeatAllowed = Boolean(input.resend) || (asksToSeeProduct(customerText) && !asksForSomethingElse(customerText));
  const repeated = (card: CatalogItem) => !repeatAllowed && !input.requested?.has(card.id) && Boolean(input.recentCards?.has(card.id));
  const { all: wanted, fresh: notRepeated, soldOut } = cardsToSend(input, issues, repeated);

  const sameName = new Map<string, number>();
  for (const product of input.products.values()) sameName.set(product.name.trim().toLowerCase(), (sameName.get(product.name.trim().toLowerCase()) ?? 0) + 1);
  const context: RenderContext = {
    // "*Cambric Straight Trouser (Black)*, *… (Ivory)*": colours of one design never read as the same piece.
    nameOf: (product) => ((sameName.get(product.name.trim().toLowerCase()) ?? 0) > 1 ? productLabel(product) : product.name),
    cardsSent: wanted.length > 0,
    carded: new Set(notRepeated.map((card) => card.id)),
    categories: [...new Set([...input.products.values()].map((product) => product.category))],
    models: modelNumbers(input.products.values()),
    links: new Set(),
    named: new Set(),
    stockTold: new Set(),
  };
  const texts = draft.messages
    .slice(0, MAX_MESSAGES)
    .map((message) => renderMessage(message, input, issues, Boolean(options.sanitize), context))
    .map((message) => {
      if (message.length <= MAX_MESSAGE_CHARS) return message;
      issues.add("a message is too long; keep each under 300 characters");
      return `${message.slice(0, MAX_MESSAGE_CHARS - 1).replace(/\s+\S*$/, "")}…`;
    })
    .filter(Boolean);
  // Cards held back as repeats take the words that pointed at them along: "ye green wala hai 👇" loses its arrow, and
  // "Here it is 👇" goes whole. If that leaves nothing to say, the cards go after all, with the words as written; a
  // sold-out piece's card never does.
  const heldBack = (wanted.length > 0 && notRepeated.length === 0) || (wanted.length === 0 && soldOut.length > 0);
  // Every card it chose was sold out: its words were written around cards that won't go, so the model rewrites them.
  if (wanted.length === 0 && soldOut.length > 0) {
    const names = soldOut.map((product) => input.refs.refOf.get(product.id) ?? product.name).join(", ");
    issues.add(`${names} is OUT OF STOCK and they didn't ask for that very piece: don't show its card or offer it; show pieces in stock instead`);
  }
  const remaining = heldBack ? texts.map(withoutPointers).filter(Boolean) : texts;
  const sendAnyway = heldBack && remaining.length === 0 && wanted.length > 0;
  const cards = sendAnyway ? wanted : notRepeated;
  const messages = sendAnyway ? texts : remaining;

  if (messages.length === 0 && cards.length === 0) issues.add("empty reply");

  const text = (value: string): OutboundAction => ({ actionId: randomUUID(), recipientChatId: input.chatId, type: "text", text: value });
  // The first card of a design names its other colours in stock (not the ones carded in this reply).
  const carded = new Set(cards.map((card) => card.id));
  const coloursNamed = new Set<string>();
  const extrasOf = (card: CatalogItem): CaptionExtras => {
    const style = input.styles?.styleOf(card);
    const otherColours = input.styles && style && !coloursNamed.has(style) ? input.styles.otherColours(card, carded) : [];
    if (style) coloursNamed.add(style);
    return { otherColours, size: input.sizeFor?.(card), siteUrl: input.siteUrl };
  };
  const photoCards = cards.flatMap((card): OutboundAction[] => {
    const photo = card.imagePaths[0];
    if (!photo) return [];
    return [{ actionId: randomUUID(), recipientChatId: input.chatId, type: "image", objectPath: photo, url: input.publicUrl(photo), caption: productCaption(card, draft.language, extrasOf(card)) }];
  });
  const listed = cards.filter((card) => !card.imagePaths[0]).map((product) => ({ product, extras: extrasOf(product) }));
  const list = listed.length ? cardList(listed, draft.language, { numbered: !photoCards.length, ask: !messages.some((message) => /\b(?:size|age|umar|umr)\b|سائز|عمر/iu.test(message)) }) : "";

  // Cards follow the message that points at them ("ye dekhein 👇", "here are some hoodies"); without one, they follow
  // the first message.
  const arrow = messages.findIndex((message) => /👇|:$/u.test(message));
  const pointer = arrow >= 0 ? arrow : messages.findIndex((message) => POINTS_IN_WORDS.test(message));
  const split = pointer >= 0 ? pointer + 1 : Math.min(1, messages.length);
  const [before, after] = [messages.slice(0, split), messages.slice(split)];
  // A list and the words that point at it are one message; what they say behind the arrow ("… 👇 Kaunsa size chahiye?")
  // comes after the list.
  const intro = list && !photoCards.length ? before.pop() : undefined;
  const [, pointing, behind] = intro?.match(arrow >= 0 ? BEHIND_THE_ARROW : BEHIND_THE_SENTENCE) ?? [];
  if (behind) after.splice(0, 1, [behind, after[0]].filter(Boolean).join("\n"));
  const cardActions = [...photoCards, ...(list ? [text([pointing ?? intro, list].filter(Boolean).join("\n\n"))] : [])];
  const actions = [...before.map(text), ...cardActions, ...after.map(text)];
  return {
    actions,
    issues: [...issues],
    shownProductIds: cards.map((card) => card.id),
    cardActionIds: cardActions.map((action) => action.actionId),
    links: [...context.links],
    namedProductIds: [...context.named],
    stockToldIds: [...context.stockTold],
  };
}

// "Saare colours dikhao", "kaunse colours hain?", "all colours": every colour of a design may get its card.
const ASKS_FOR_COLOURS =
  /\b(?:all|saare|sare|saray|sab|tamam|baqi|baki)\s+(?:colou?rs?|rang|shades)\b|\bcolou?rs?\s+(?:dikha\w*|bhej\w*|show|send)\b|\b(?:kaunse|kaun\s+se|konse|kon\s+se|which)\s+(?:colou?rs?|rang)\b|سارے\s*رنگ|تمام\s*رنگ|کون\s*سے\s*رنگ/iu;

// Two pieces of one name, price and sizes, neither with a photo: a second card of it would only look like a mistake.
const looksLike = (one: CatalogItem, other: CatalogItem) =>
  !one.imagePaths.length && !other.imagePaths.length && one.pricePkr === other.pricePkr && productLabel(one) === productLabel(other) && inStockSizes(one).join() === inStockSizes(other).join();

// The products to card, at most three, in the order asked. Colours of one design get one card (the first asked for,
// naming the others), unless the customer named those colours, asked for every colour, or named the piece by its code.
// `fresh` is the same choice once the cards just sent are taken out first, so a colour whose card went out makes way
// for the next one asked for ("koi aur colour hai?" after Black's card: Ivory's, not nothing). A sold-out piece the
// customer didn't ask for is never carded, whoever chose it (search results, alternatives, the model): `soldOut` lists
// those, taken out before a design's card is picked so a colour in stock gets it.
function cardsToSend(
  input: ComposeInput,
  issues: Set<string>,
  repeated: (product: CatalogItem) => boolean,
): { all: CatalogItem[]; fresh: CatalogItem[]; soldOut: CatalogItem[] } {
  const customerText = input.customerText ?? "";
  const words = new Set(tokenize(customerText));
  const colours = new Set([...words].map(colorOf).filter(Boolean));
  const everyColour = ASKS_FOR_COLOURS.test(customerText);
  const namedColour = (product: CatalogItem) => tokenize(product.color ?? "").some((word) => words.has(word) || colours.has(colorOf(word)));
  const offerable = (product: CatalogItem) => isInStock(product) || Boolean(input.requested?.has(product.id) || input.askedFor?.has(product.id));
  const asked: CatalogItem[] = [];
  const soldOut: CatalogItem[] = [];
  for (const ref of input.draft.showProducts) {
    const product = input.refs.byRef.get(ref.trim().toUpperCase());
    const fresh = product ? input.products.get(product.id) : undefined;
    if (!fresh) issues.add(`unknown product ref ${ref} in show_products`);
    else if (asked.some((card) => card.id === fresh.id) || soldOut.some((card) => card.id === fresh.id)) continue;
    else if (!offerable(fresh)) soldOut.push(fresh);
    else if (!asked.some((card) => looksLike(card, fresh))) asked.push(fresh);
  }
  const choose = (candidates: readonly CatalogItem[]) => {
    const chosen: CatalogItem[] = [];
    const designs = new Set<string>();
    for (const product of candidates) {
      if (chosen.length >= 3) break;
      const design = input.styles?.styleOf(product);
      if (design && designs.has(design) && !everyColour && !namedColour(product) && !input.requested?.has(product.id)) continue;
      if (design) designs.add(design);
      chosen.push(product);
    }
    return chosen;
  };
  return { all: choose(asked), fresh: choose(asked.filter((product) => !repeated(product))), soldOut };
}
