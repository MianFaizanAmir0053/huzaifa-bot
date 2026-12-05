import type { Language } from "@huzaifa/contracts";
import { formatPrice } from "../agent/compose";
import { normalizePhone, type OrderStatus } from "./cart";

// Orders a customer asks about on WhatsApp ("mera order kahan hai?"). The bot may talk about an order only when it
// was placed in this chat, placed (on the website, say) with this WhatsApp number, or named by its number together
// with the phone it was placed with: the same rule as the store's tracking page. Nothing is said about any other.

export type FoundOrder = {
  number: number;
  status: Exclude<OrderStatus, "draft">;
  channel: "whatsapp" | "web";
  placedAt: string | null;
  items: { name: string; size: string; quantity: number }[];
  itemsTotalPkr: number;
  deliveryFeePkr: number | null;
  payment: "cod" | "bank_transfer" | null;
  trackingNumber: string | null;
  cancelReason: string | null;
  // For the link to the order's own page; null before the storefront migration.
  accessToken: string | null;
  // Placed in this chat, with their WhatsApp number, or named by the number and phone they wrote.
  match: "chat" | "phone" | "given";
};

// `available` is false until the orders migration is applied.
export type OrderLookup = { available: false } | { available: true; orders: FoundOrder[] };
export const NO_LOOKUP: OrderLookup = { available: false };

export type OrderLookupQuery = {
  conversationId: string;
  // Their WhatsApp number (923001234567), when known.
  whatsappPhone: string | null;
  // Every 3–7 digit number they wrote lately, and every phone number: a pair only counts when both match one order.
  numbers: readonly number[];
  phones: readonly string[];
};

// Orders found through this chat or their number are only brought up for this long; one they name, at any age.
export const LOOKUP_RECENT_DAYS = 60;
export const MAX_FOUND_ORDERS = 5;

const toAsciiDigits = (text: string) => text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
// Anything that could be a phone number: digits with spaces, dashes, dots or brackets between them.
const PHONE_LIKE = /(?:\+|00)?\d[\d\s\-().]{8,17}\d/g;
// A comma or dot only joins digits ("4,850", "12.50"); after or before a word it's punctuation ("number 1639, phone…",
// "order no.1639").
const NUMBER = /(?<!\d|\d[,.])(\d{3,7})(?!\d|[,.]\d)/g;
// "order 1639", "order no. 1639", "order number #1639", "#1639", "آرڈر نمبر 1639": a number they mean as an order's.
const NAMED_ORDER = /(?:#|\border\s*(?:no\.?|number|nambar|num)?\s*[:#]?|آرڈر\s*(?:نمبر)?\s*#?)\s*(\d{3,7})(?!\d)/giu;

// The phone number inside a run of digits and spaces ("1639 0300 1234567": the order number, then the phone), and
// what's left around it.
function splitPhone(run: string): { phone: string; rest: string } | null {
  const tokens = run.trim().split(/\s+/);
  for (let start = 0; start < tokens.length; start += 1) {
    for (let end = tokens.length; end > start; end -= 1) {
      const phone = normalizePhone(tokens.slice(start, end).join(" "));
      if (phone) return { phone, rest: [...tokens.slice(0, start), ...tokens.slice(end)].join(" ") };
    }
  }
  return null;
}

// Order numbers and phone numbers in the customer's recent messages, oldest first. `named` are the numbers they
// clearly called an order number, to say when one doesn't match; `numbers` are all candidates (a stray price or house
// number does no harm: it has to match an order together with its phone).
export function orderClues(texts: readonly string[]): { numbers: number[]; named: number[]; phones: string[] } {
  const numbers = new Set<number>();
  const named = new Set<number>();
  const phones = new Set<string>();
  for (const raw of texts) {
    const text = toAsciiDigits(raw).replace(PHONE_LIKE, (run) => {
      const found = splitPhone(run);
      if (!found) return run;
      phones.add(found.phone);
      return ` ${found.rest} `;
    });
    for (const match of text.matchAll(NUMBER)) numbers.add(Number(match[1]));
    for (const match of text.matchAll(NAMED_ORDER)) {
      named.add(Number(match[1]));
      numbers.add(Number(match[1]));
    }
  }
  return { numbers: [...numbers].slice(-10), named: [...named].slice(-3), phones: [...phones].slice(-5) };
}

export type OrderLookupRow = {
  order_number: number;
  status: OrderStatus;
  conversation_id: string | null;
  phone: string | null;
  placed_at: string | null;
  created_at: string;
  items_total_pkr: number;
  delivery_fee_pkr: number | null;
  cancel_reason: string | null;
  // Missing before the storefront migration.
  channel?: "whatsapp" | "web";
  payment_method?: "cod" | "bank_transfer" | null;
  access_token?: string | null;
  // Missing before the packing migration.
  tracking_number?: string | null;
  order_items: { product_name: string; size_label: string; quantity: number; line_number: number }[];
};

// The rows the database matched (an order may come back from both lookups), labelled with how, newest first; old
// ones the customer didn't name are left out.
export function toFoundOrders(rows: readonly OrderLookupRow[], query: OrderLookupQuery, now: Date = new Date()): FoundOrder[] {
  const phones = new Set([...query.phones, ...(query.whatsappPhone ? [query.whatsappPhone] : [])]);
  const named = new Set(query.numbers);
  const found: FoundOrder[] = [];
  const seen = new Set<number>();
  for (const row of rows) {
    if (row.status === "draft" || seen.has(row.order_number)) continue;
    seen.add(row.order_number);
    const given = named.has(row.order_number) && row.phone !== null && phones.has(row.phone);
    const match = given ? "given" : row.conversation_id === query.conversationId ? "chat" : row.phone !== null && row.phone === query.whatsappPhone ? "phone" : null;
    if (!match) continue;
    const when = Date.parse(row.placed_at ?? row.created_at);
    if (match !== "given" && now.getTime() - when > LOOKUP_RECENT_DAYS * 86_400_000) continue;
    found.push({
      number: row.order_number,
      status: row.status,
      channel: row.channel ?? "whatsapp",
      placedAt: row.placed_at,
      items: [...row.order_items].sort((a, b) => a.line_number - b.line_number).map((item) => ({ name: item.product_name, size: item.size_label, quantity: item.quantity })),
      itemsTotalPkr: row.items_total_pkr,
      deliveryFeePkr: row.delivery_fee_pkr,
      payment: row.payment_method ?? null,
      trackingNumber: row.tracking_number?.trim() || null,
      cancelReason: row.cancel_reason?.trim() || null,
      accessToken: row.access_token ?? null,
      match,
    });
  }
  // The ones they named first, so a long list of recent orders can't push them out; then newest first.
  const wasNamed = (order: FoundOrder) => Number(order.match === "given");
  return found
    .sort((a, b) => wasNamed(b) - wasNamed(a) || Date.parse(b.placedAt ?? "") - Date.parse(a.placedAt ?? "") || b.number - a.number)
    .slice(0, MAX_FOUND_ORDERS);
}

const MODEL_STATUS: Record<FoundOrder["status"], string> = {
  placed: "placed, waiting for the shop to confirm",
  confirmed: "confirmed by the shop, being prepared",
  packed: "packed, about to go to the courier",
  shipped: "shipped",
  delivered: "delivered",
  cancelled: "cancelled",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// Pakistan time (UTC+5, no daylight saving).
const PKT_OFFSET_MS = 5 * 3_600_000;

// "5 Dec", or "5 Dec 2025" from another year, in Pakistan time. Written out by hand: the runtime's locale data
// differs between Node versions ("Sep" or "Sept").
function shortDate(iso: string | null, now: Date): string {
  if (!iso) return "";
  const date = new Date(Date.parse(iso) + PKT_OFFSET_MS);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getUTCFullYear();
  const sameYear = year === new Date(now.getTime() + PKT_OFFSET_MS).getUTCFullYear();
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}${sameYear ? "" : ` ${year}`}`;
}

function itemList(items: FoundOrder["items"], max: number): string {
  const shown = items.slice(0, max).map((item) => `${item.name} (${item.size}) ×${item.quantity}`);
  return items.length > max ? `${shown.join(", ")} +${items.length - max} more` : shown.join(", ");
}

// ORDERS ON FILE, for the model: which orders it may talk about, and a note when the number they gave matched none.
export function ordersOnFile(orders: readonly FoundOrder[], named: readonly number[], now: Date = new Date()): string {
  const rows = orders.map((order) => {
    const parts = [
      `#${order.number}`,
      order.channel === "web" ? "website order" : "WhatsApp order",
      order.placedAt ? `placed ${shortDate(order.placedAt, now)}` : "",
      `${MODEL_STATUS[order.status]}${order.trackingNumber && order.status !== "cancelled" ? " (tracking number on file)" : ""}`,
      itemList(order.items, 3),
      order.match === "given" ? "found by the order number and phone they gave" : "",
    ];
    return `- ${parts.filter(Boolean).join(" · ")}`;
  });
  if (!rows.length) rows.push("None for this chat or their WhatsApp number.");
  const unmatched = named.filter((number) => !orders.some((order) => order.number === number));
  if (unmatched.length) {
    rows.push(
      `They mentioned order ${unmatched.map((number) => `#${number}`).join(", ")}: no order matches that with this chat, their WhatsApp number or a phone number they wrote. Ask for the phone number used when ordering; don't say whether that order exists.`,
    );
  }
  return rows.join("\n");
}

const STATUS_LABEL: Record<FoundOrder["status"], Record<Language, string>> = {
  placed: { en: "Received, waiting for the shop to confirm", roman_ur: "Mil gaya hai, shop confirm karegi", ur: "موصول ہو گیا، دکان تصدیق کرے گی" },
  confirmed: { en: "Confirmed, being prepared", roman_ur: "Confirm ho gaya, tayyar ho raha hai", ur: "کنفرم ہو گیا، تیار ہو رہا ہے" },
  packed: { en: "Packed, going to the courier soon", roman_ur: "Pack ho gaya, jald courier ko diya jayega", ur: "پیک ہو گیا، جلد کوریئر کے حوالے ہو گا" },
  shipped: { en: "On its way with the courier 🚚", roman_ur: "Courier ke paas hai, raaste mein 🚚", ur: "کوریئر کے ساتھ راستے میں ہے 🚚" },
  delivered: { en: "Delivered ✅", roman_ur: "Deliver ho gaya ✅", ur: "پہنچ گیا ✅" },
  cancelled: { en: "Cancelled", roman_ur: "Cancel ho gaya", ur: "منسوخ ہو گیا" },
};

const CARD_WORDS: Record<Language, { order: string; status: string; tracking: string; total: string; itemsTotal: string; cod: string; bank: string; reason: string; more: string; details: string; comma: string }> = {
  en: { order: "Order", status: "Status", tracking: "Courier tracking", total: "Total", itemsTotal: "Items", cod: "cash on delivery", bank: "bank transfer", reason: "Reason", more: "more", details: "Full details", comma: ", " },
  roman_ur: { order: "Order", status: "Status", tracking: "Tracking", total: "Total", itemsTotal: "Items ka total", cod: "cash on delivery", bank: "bank transfer", reason: "Wajah", more: "aur", details: "Poori tafseel", comma: ", " },
  ur: { order: "آرڈر", status: "اسٹیٹس", tracking: "ٹریکنگ", total: "کل رقم", itemsTotal: "اشیاء کی رقم", cod: "کیش آن ڈیلیوری", bank: "بینک ٹرانسفر", reason: "وجہ", more: "مزید", details: "مکمل تفصیل", comma: "، " },
};

// The order's status as the customer gets it: written by code, so the number, total and tracking are always right.
export function renderOrderStatus(order: FoundOrder, language: Language, baseUrl?: string, now: Date = new Date()): string {
  const words = CARD_WORDS[language];
  const date = shortDate(order.placedAt, now);
  const lines = [`📦 ${words.order} #${order.number}${date ? ` · ${date}` : ""}`, `${words.status}: ${STATUS_LABEL[order.status][language]}`];
  if (order.status === "cancelled" && order.cancelReason) lines.push(`${words.reason}: ${order.cancelReason}`);
  if (order.trackingNumber && order.status !== "cancelled") lines.push(`${words.tracking}: ${order.trackingNumber}`);
  for (const item of order.items.slice(0, 4)) lines.push(`• ${item.name} (${item.size}) × ${item.quantity}`);
  if (order.items.length > 4) lines.push(`+${order.items.length - 4} ${words.more}`);
  const payment = order.payment === "cod" ? words.cod : order.payment === "bank_transfer" ? words.bank : "";
  const money = order.deliveryFeePkr === null ? `${words.itemsTotal}: ${formatPrice(order.itemsTotalPkr)}` : `${words.total}: ${formatPrice(order.itemsTotalPkr + order.deliveryFeePkr)}`;
  lines.push(payment ? `${money}${words.comma}${payment}` : money);
  if (baseUrl && order.accessToken) lines.push(`${words.details}: ${baseUrl.replace(/\/$/, "")}/order/${order.accessToken}`);
  return lines.join("\n");
}

// Said before the status when the AI is unavailable and the rules answer.
export function orderStatusIntro(language: Language): string {
  return { en: "Here's the latest on your order 👇", roman_ur: "Ye raha aap ke order ka status 👇", ur: "یہ رہا آپ کے آرڈر کا اسٹیٹس 👇" }[language];
}

const ORDER_WORD = String.raw`(?:\b(?:order|parcel)\b|آرڈر|پارسل)`;
const STATUS_WORD = String.raw`(?:\b(?:status|track(?:ing)?|kahan|kahaan|kidhar|kab|where|when|update|dispatch(?:ed)?|ship(?:ped)?|deliver(?:ed|y)?|pohanch\w*|pohonch\w*|pahunch\w*|aya|aaya|ayega|aayega|aaega|milega|mila)\b|کہاں|کب|پہنچ|ٹریک|اسٹیٹس|سٹیٹس)`;
const ASKS_ABOUT_ORDER = new RegExp(String.raw`${ORDER_WORD}[^.?!؟\n]{0,40}${STATUS_WORD}|${STATUS_WORD}[^.?!؟\n]{0,40}${ORDER_WORD}|\btrack(?:ing)?\b`, "iu");
// "L size order karna hai, delivery kab tak?" wants to buy: that goes to the team as an order, not a status question.
const WANTS_TO_ORDER =
  /\border\s+(?:karna|krna|karni|krni|karwana|krwana|dena|deni|kar\s*(?:do|dein|den|doon|dun)|kr\s*(?:do|dein|den)|place\s+karna)\b|\b(?:want|like|wanna)\s+to\s+order\b|\bplace\s+an?\s+order\b|آرڈر\s*(?:کرنا|دینا|کر\s*دیں)/iu;

// "Mera order kahan hai?", "order status", "track my parcel": for the rules, when the AI can't read the message.
export function asksAboutOrder(text: string): boolean {
  return ASKS_ABOUT_ORDER.test(text) && !WANTS_TO_ORDER.test(text);
}

// The order they mean: one whose number they wrote, otherwise the newest.
export function pickOrder(orders: readonly FoundOrder[], named: readonly number[]): FoundOrder | null {
  return orders.find((order) => named.includes(order.number)) ?? orders[0] ?? null;
}
