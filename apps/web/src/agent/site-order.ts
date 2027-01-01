import type { Language } from "@huzaifa/contracts";
import { codeKey, productsByCode } from "../catalog/codes";
import { letterSize } from "../catalog/admin/validation";
import { hasUnknownSizes, isInStock, type CatalogItem } from "../catalog/search";
import { productLabel } from "../catalog/styles";
import type { ShopStatus } from "../shop/settings";
import { fitsText, readOrders } from "../storefront/chat";
import { choiceFor, sizePicker, type SizePicker } from "../storefront/sizes";
import { formatPrice } from "./compose";
import { asksSize, parseSizeChart, sizeForChest, UNSURE, usesChart } from "./fit";
import { nameForTeam, requestStatus } from "./order-request";
import { pieceInStock, type Wish } from "./stock";

// An order from the website's button (storefront/chat.ts). Its text has everything the team needs, so code reads and
// answers it, with or without the AI: the item, size and price come from the database, never from the message. One in the
// customer's own words goes the same way, as soon as code knows the piece and its size.

export type OrderedPiece = {
  product: CatalogItem;
  // The size picked on the page, or as the customer rewrote it; null when they aren't sure, or it comes in one size.
  size: string | null;
  // "chest 41-43 in", from the shop's size guide.
  fits?: string;
  // Their own chest in inches, when they gave it, and the chart's size for it when that is another one.
  chest?: number;
  chestSize?: string;
  // How many of it, when it's more than one.
  quantity?: number;
  status:
    // Goes to the team: the size is in stock, or there's none to pick.
    | "ready"
    // Goes to the team, who look for the size: it isn't recorded. The piece itself is in stock.
    | "check"
    // Not sure of the size: they're asked for their chest first, for a piece in the size chart's sizes.
    | "ask"
    // ...or the team helps them choose, for anything else.
    | "help"
    // They pick another size first.
    | "size_gone"
    | "sold_out";
  // The sizes they can have instead.
  open: string[];
};

export type SiteOrder = {
  pieces: OrderedPiece[];
  // What the customer typed along with it.
  words: string;
  // It was written in the chat, not sent from the website.
  inChat?: boolean;
};

// Null for any other message. An order for a piece that's no longer in the catalog is one too: the usual path hands it
// to the team as it was written.
export function readSiteOrder(text: string, catalog: readonly CatalogItem[], guide: string): SiteOrder | null {
  const { orders, rest } = readOrders(text);
  const pieces: OrderedPiece[] = [];
  for (const order of orders) {
    const [product] = productsByCode(`code ${order.code}`, catalog, 1);
    if (!product) return null;
    const piece = placed(product, order.size, guide, order.chest);
    const again = pieces.findIndex((other) => other.product.id === piece.product.id && other.size === piece.size);
    if (again < 0) pieces.push(piece);
    // Sent once more with their chest filled in.
    else if (piece.chest !== undefined) pieces[again] = piece;
  }
  return pieces.length ? { pieces, words: rest } : null;
}

function placed(product: CatalogItem, asked: string | null, guide: string, chest?: number): OrderedPiece {
  const picker = sizePicker(product, guide);
  const open = (picker?.choices ?? []).filter((choice) => choice.state !== "gone").map((choice) => choice.label);
  if (!isInStock(product)) return { product, size: asked, status: "sold_out", open };
  if (!picker) return { product, size: null, status: "ready", open };
  const chart = picker.measure === "chest" && chest !== undefined ? parseSizeChart(guide) : null;
  const byChest = chart ? sizeForChest(chart, chest!) : undefined;
  // Not sure of the size: their chest says it.
  const wanted = asked ?? byChest;
  if (!wanted) return { product, size: null, ...(chart ? { chest } : {}), status: !chart && usesChart(product) && Boolean(picker.measure) ? "ask" : "help", open };
  const choice = choiceFor(picker, wanted);
  const size = choice?.label ?? wanted;
  const about = {
    product, size, fits: choice && fitsText(choice.measures), open,
    ...(chart ? { chest, chestSize: byChest && byChest !== letterSize(size) ? byChest : undefined } : {}),
  };
  if (choice && choice.state !== "gone") return { ...about, status: choice.state === "check" ? "check" : "ready" };
  // A size the customer typed over the picked one: the shop may have it when it hasn't recorded them.
  return { ...about, status: hasUnknownSizes(product) ? "check" : "size_gone" };
}

// An order in words, as code made it out: every piece in the sizes they want it in.
export const orderInChat = (wishes: readonly Wish[], guide: string, chest?: number): SiteOrder => ({
  pieces: wishes.flatMap(({ product, sizes, quantity = 1 }) =>
    (sizes.length ? sizes : [null]).map((size) => ({ ...placed(product, size, guide, chest), ...(quantity > 1 && sizes.length < 2 ? { quantity } : {}) })),
  ),
  words: "",
  inChat: true,
});

// "Not sure of my size", from someone who told the bot their size or chest earlier in this chat.
export function withKnownSize(order: SiteOrder, known: { size?: string; chest?: number } | null, guide: string): SiteOrder {
  if (!known?.size) return order;
  return { ...order, pieces: order.pieces.map((piece) => (piece.status === "ask" ? placed(piece.product, known.size!, guide, known.chest) : piece)) };
}

// "M hai?", "nahi rehne dein": no answer to "which size?", so the usual path takes it.
const ASKS_OR_DECLINES =
  /[?؟]|\b(?:nahi|nhi|nahin|nai|cancel|rehne|mat|no|not|don'?t|kya|kab|kitn\w*|kaise|kese|kahan|kyun|kaun\w*|kon\w*|when|how|what|where|why|which)\b|نہیں|کیا|کب|کتن|کیسے|کون/iu;
const LETTER = /^(?:XX?S|S|M|L|X{1,3}L|[2-5]XL)$/i;

// The one waist or age a short answer names: "32 kar dein", "5-6".
function numberedChoice(picker: SizePicker, text: string): string | undefined {
  if (picker.kind === "letter") return undefined;
  const numbers = (text.match(/\d{1,2}(?:\s*-\s*\d{1,2})?/g) ?? []).map((number) => number.replace(/\s/g, ""));
  const named = picker.choices.filter((choice) => numbers.includes(choice.label.match(/^\d+(?:-\d+)?/)?.[0] ?? ""));
  return named.length === 1 ? named[0]!.label : undefined;
}

// The answer to a size the bot asked for an order (they weren't sure of it, or theirs is sold out): the order goes on
// with it, and those pieces reach the team now. Null when the message is anything else.
export function resumeOrder(input: {
  text: string;
  // The customer's messages before this one, newest first, and the bot's last reply.
  earlier: readonly string[];
  lastReply: readonly string[];
  // The size this message names, then the one their chest gives.
  sizes: readonly (string | undefined)[];
  // Their chest, when they said it, and whether the size chart doesn't cover it.
  chest?: number;
  offChart: boolean;
  catalog: readonly CatalogItem[];
  guide: string;
}): SiteOrder | null {
  const { text, guide } = input;
  const unsure = UNSURE.test(text);
  if (!unsure && ASKS_OR_DECLINES.test(text)) return null;
  const waiting = input.earlier.map((message) => readSiteOrder(message, input.catalog, guide)).find((order) => order !== null);
  const pieces = (waiting?.pieces ?? []).flatMap((piece): OrderedPiece[] => {
    const name = `*${productLabel(piece.product)}*`;
    const asked = (piece.status === "ask" || piece.status === "size_gone") && input.lastReply.some((message) => message.includes(name) && asksSize([message]));
    const picker = asked ? sizePicker(piece.product, guide) : null;
    if (!picker) return [];
    const sizes = [...input.sizes.map((size) => size && (choiceFor(picker, size)?.label ?? (picker.kind === "letter" && LETTER.test(size) ? size : undefined))), numberedChoice(picker, text)];
    const size = sizes.find((candidate) => candidate && candidate !== piece.size);
    if (size) return [placed(piece.product, size, guide, piece.chest ?? input.chest)];
    return piece.status === "ask" && (unsure || input.offChart) ? [{ ...piece, chest: input.chest, status: "help" }] : [];
  });
  return pieces.length ? { pieces, words: text } : null;
}

export const forTeam = (order: SiteOrder): OrderedPiece[] => order.pieces.filter((piece) => ["ready", "check", "help"].includes(piece.status));

// The same order sent before (a second tap on the button). Not when it now has their chest.
export function sentBefore(order: SiteOrder, earlier: readonly string[]): boolean {
  const orders = earlier.flatMap((text) => readOrders(text).orders);
  const same = (piece: OrderedPiece, old: (typeof orders)[number]) =>
    codeKey(old.code) === codeKey(piece.product.sku) && (old.size ?? "").toLowerCase() === (piece.size ?? "").toLowerCase() && (piece.chest === undefined || old.chest === piece.chest);
  return forTeam(order).every((piece) => orders.some((old) => same(piece, old)));
}

// ---- The reply.

const LABELS: Record<Language, { opening: string; size: string; chest: string; price: string }> = {
  en: { opening: "Got your order request 👍", size: "Size", chest: "Your chest", price: "Price" },
  roman_ur: { opening: "Aap ki order request mil gayi 👍", size: "Size", chest: "Aap ka chest", price: "Qeemat" },
  ur: { opening: "آپ کی آرڈر ریکویسٹ مل گئی 👍", size: "سائز", chest: "آپ کا سینہ", price: "قیمت" },
};

export const chestLine = (language: Language, chest: number) => `${LABELS[language].chest}: ${chest} in`;

// The sizes of it that nobody recorded: whether the piece is in stock stands with each of them, this is left for the team.
const unrecordedIn = (pieces: readonly OrderedPiece[]): string[] => pieces.flatMap((piece) => (piece.status === "check" && piece.size ? [piece.size] : []));

function askLine(language: Language): string {
  return {
    en: "What's your chest in inches? Or tell me the size you usually wear, and I'll pass the order on.",
    roman_ur: "Size ke liye apna chest inches mein bata dein, ya jo size aap aam tor par pehente hain wo bata dein. Phir main order aage bhej deta hoon.",
    ur: "سائز کے لیے اپنا سینہ انچ میں بتا دیں، یا جو سائز آپ عام طور پر پہنتے ہیں وہ بتا دیں۔ پھر میں آرڈر آگے بھیج دیتا ہوں۔",
  }[language];
}

function unavailableLine(piece: OrderedPiece, language: Language, similarFollows: boolean): string {
  const name = `*${productLabel(piece.product)}*`;
  if (piece.status === "sold_out") {
    const line = { en: `Sorry, ${name} has just sold out.`, roman_ur: `Sorry, ${name} abhi khatam ho gaya hai.`, ur: `معذرت، ${name} ابھی ختم ہو گیا ہے۔` }[language];
    return similarFollows ? line : `${line} ${{ en: "Should I show you something else?", roman_ur: "Kuch aur dikha doon?", ur: "کچھ اور دکھا دوں؟" }[language]}`;
  }
  const open = piece.open.join(", ");
  return {
    en: `Sorry, ${name} isn't available in size ${piece.size} right now. In stock: ${open}. Which one would you like?`,
    roman_ur: `Sorry, ${name} abhi ${piece.size} size mein nahi hai. Stock mein ye hain: ${open}. Kaunsa chahiye?`,
    ur: `معذرت، ${name} ابھی ${piece.size} سائز میں نہیں ہے۔ اسٹاک میں یہ ہیں: ${open}۔ کون سا چاہیے؟`,
  }[language];
}

// `similarFollows`: pieces like the sold-out one go out right after this. `checkedNow`: the stock is the till's own, just now
// (stock.ts). `colour`: one they asked for in the chat that isn't recorded. `invite`: what else would help, their chest.
type ReplyOptions = { similarFollows?: boolean; checkedNow?: boolean; colour?: string; invite?: string };
export function siteOrderReply(order: SiteOrder, language: Language, status: ShopStatus, { similarFollows = false, checkedNow = false, colour, invite }: ReplyOptions = {}): string {
  const labels = LABELS[language];
  // The code after the name also keeps this from reading as the piece's card (memory.ts TEXT_CARD).
  const block = ({ product, size, fits, chest, quantity, status: state }: OrderedPiece) =>
    [
      `*${productLabel(product)}* (${product.sku})${quantity ? ` × ${quantity}` : ""}`,
      size && `${labels.size}: ${size}${fits ? ` (${fits})` : ""}`,
      chest !== undefined && chestLine(language, chest),
      `${labels.price}: ${formatPrice(product.pricePkr)}`,
      pieceInStock(state === "ready" ? size : null, language, checkedNow),
    ].filter(Boolean).join("\n");
  const asked = order.pieces.filter((piece) => piece.status === "ask");
  const unavailable = order.pieces.filter((piece) => piece.status === "size_gone" || piece.status === "sold_out");
  const team = forTeam(order);
  const sizes = unrecordedIn(team);
  const open = { sizes, help: !sizes.length && team.some((piece) => piece.status === "help"), colour };
  return [
    ...(team.length || asked.length ? [labels.opening, ...[...team, ...asked].map(block)] : []),
    ...(team.length ? [requestStatus(open, language, status, asked.length || unavailable.length ? false : (invite || true))] : []),
    ...unavailable.map((piece) => unavailableLine(piece, language, similarFollows)),
    ...(asked.length ? [askLine(language)] : []),
  ].join("\n\n");
}

// Without the AI nobody answers what else they wrote: the team's alert carries it.
export function restForTeam(language: Language): string {
  return { en: "The team will see the rest of your message too.", roman_ur: "Aap ki baqi baat bhi team dekh legi.", ur: "آپ کی باقی بات بھی ٹیم دیکھ لے گی۔" }[language];
}

// ---- What the team gets.

const TEAM_NOTES: Partial<Record<OrderedPiece["status"], string>> = {
  check: "size not recorded, please check the shelf",
  help: "not sure of the size, please help them choose",
  ask: "not sure of the size, the bot is asking for their chest",
  size_gone: "size not in stock, the bot is asking for another",
  sold_out: "sold out",
};

// "BDG Hoodie (BDG01), size L (chest 41-43 in), their chest 42 in, Rs 2,500", one per piece.
export function teamLines(order: SiteOrder): string[] {
  return order.pieces.map(({ product, size, fits, chest, chestSize, quantity, status }) => {
    const note = TEAM_NOTES[status];
    return [
      `${productLabel(product)} (${product.sku})`,
      size && `size ${size}${fits ? ` (${fits})` : ""}`,
      quantity && `${quantity} pieces`,
      chest !== undefined && `their chest ${chest} in${chestSize ? ` (size ${chestSize} by the chart)` : ""}`,
      `${formatPrice(product.pricePkr)}${note ? ` (${note})` : ""}`,
    ].filter(Boolean).join(", ");
  });
}

// Why the team is called in, as the admin lists it: the price is left out. In the words the model uses for an order
// (prompt.ts), when they wrote it in the chat. `before`: what the team has of them already, as order-request.ts names it.
export function orderReason(order: SiteOrder, before = "", catalog: readonly CatalogItem[] = []): string {
  const toCheck = (piece: OrderedPiece) => (order.inChat && piece.status === "check" ? " (check the size)" : "");
  const pieces = order.pieces.map((piece) =>
    [order.inChat ? nameForTeam(piece.product, catalog) : `${productLabel(piece.product)} (${piece.product.sku})`, piece.size && `size ${piece.size}${toCheck(piece)}`, piece.quantity && `${piece.quantity} pieces`, piece.chest !== undefined && `chest ${piece.chest} in`].filter(Boolean).join(", "),
  );
  return `${order.inChat ? "Wants to order" : "Ordered on the website"}: ${[...pieces, before].filter(Boolean).join("; ")}`;
}

// Did the customer write more than a greeting or their size with it?
const GREETING = "assalam\\w*|asalam\\w*|salam\\w*|walaikum|alaikum|o|aoa|hi|hello|hey|bhai|brother|sir|madam|please|plz|pls|ji|jee|السلام|علیکم|سلام|بھائی|جی";
const SIZE_ANSWER =
  "xx?s|s|m|l|x{1,3}l|[2-5]xl|small|medium|large|\\d{1,3}|sizes?|chest|seena|sina|chati|inch(?:es)?|cm|years?|saal|mera|meri|my|is|its|it's|i|wear|usually|pehe?n\\w*|hoon|hun|hu|hai|he|h|hain|ka|ki|ke|wala|wali|kar\\w*|kr\\w*|dein|den|do|de|bhej\\w*|chah?i?ye|theek|thik|ok|okay|done|haan|han|yes|sahi|order|confirm|one|the|want|take|will|سائز|سینہ|انچ|میرا|ہے|کر|دیں|دو|چاہیے|ٹھیک|ہاں";
const NOTHING_MORE = new RegExp(String.raw`^(?:[\s\p{P}\p{S}]|(?<![\p{L}\p{N}])(?:${GREETING}|${SIZE_ANSWER})(?![\p{L}\p{N}]))*$`, "iu");

export const saysMore = (order: SiteOrder): boolean => !NOTHING_MORE.test(order.words) && !UNSURE.test(order.words);
