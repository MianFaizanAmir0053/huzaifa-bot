import { typedChest } from "./chest";
import { formatRs } from "./types";

// WhatsApp links from the catalog to the shop's number, where the bot answers.

type ChatProduct = { name: string; color: string | null; sku: string; href: string };
type OrderProduct = ChatProduct & { pricePkr: number };

const nameOf = (product: Pick<ChatProduct, "name" | "color">): string =>
  product.color && !product.name.toLowerCase().includes(product.color.toLowerCase()) ? `${product.name} (${product.color})` : product.name;
const pageOf = (product: ChatProduct, origin: string, size = ""): string => `${origin.replace(/\/$/, "")}${product.href}${size ? `?size=${encodeURIComponent(size)}` : ""}`;
const waLink = (whatsappNumber: string, text: string): string | null => (whatsappNumber ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(text)}` : null);

// The first message names the product and its code, so the bot knows at once which piece the customer means; the
// page link makes WhatsApp show its photo in the chat.
export function productChatText(product: ChatProduct, origin?: string): string {
  return `Assalam o Alaikum, I have a question about ${nameOf(product)}, code ${product.sku}.${origin ? ` ${pageOf(product, origin)}` : ""}`;
}

// The rest of such a message, for reading the customer's size: "Export Jeans (L)" says nothing about it.
export const withoutAskedItem = (text: string): string => text.replace(/\bI have a question about [^\n]*?, code \S+/gi, " ");

// Null when no WhatsApp number is set (the buttons are hidden then).
export function productChatHref(whatsappNumber: string, product: ChatProduct, origin?: string): string | null {
  return waLink(whatsappNumber, productChatText(product, origin));
}

// ---- The order button. It writes the order below into the customer's WhatsApp; the bot reads it back with readOrders,
// so the two are kept (and tested) together.

// The size picked on the page; "unsure" for "not sure of my size"; null for a piece that comes in one size.
export type OrderSize = { label: string; value: string; fits?: string } | "unsure" | null;

// "chest 41-43 in, waist 35-37 in": what a size measures, for the order and the team. Empty when nobody wrote it down.
export const fitsText = (measures: readonly { name: string; inches: string }[]): string => measures.map(({ name, inches }) => `${name.toLowerCase()} ${inches} in`).join(", ");

const ORDER_OPENING = "I want to order:";
const UNSURE = "not sure, please help me choose";

// `chest`: their own, in inches, when they entered it.
export function productOrderText(product: OrderProduct, size: OrderSize, origin?: string, chest?: number): string {
  const picked = size && size !== "unsure" ? size : null;
  return [
    `Assalam o Alaikum, ${ORDER_OPENING}`,
    nameOf(product),
    ...(size ? [`*Size: ${picked ? picked.label : UNSURE}*${picked?.fits ? ` (${picked.fits})` : ""}`] : []),
    ...(chest === undefined ? [] : [`*My chest: ${chest} in*`]),
    `Code: ${product.sku}`,
    `Price: ${formatRs(product.pricePkr)}`,
    ...(origin ? [pageOf(product, origin, picked?.value)] : []),
  ].join("\n");
}

export function productOrderHref(whatsappNumber: string, product: OrderProduct, size: OrderSize, origin?: string, chest?: number): string | null {
  return waLink(whatsappNumber, productOrderText(product, size, origin, chest));
}

export type SiteOrder = { code: string; size: string | null; unsure: boolean; chest?: number };

// The customer may have changed the size, or typed before or after the order; several orders can come as one message.
const ORDER = /(?:^|\n)[^\n]*\bi want to order:[ \t]*\n+[^\n]+\n+(?:[ \t]*\*?[ \t]*size:[ \t]*([^\n*(]*)[^\n]*\n+)?(?:[ \t]*\*?[ \t]*my chest:[ \t]*([^\n*]*)[^\n]*\n+)?[ \t]*code:[ \t]*([^\n]+?)[ \t]*(?=\n|$)(?:\n+[ \t]*price:[^\n]*)?(?:\n+[ \t]*https?:\/\/\S*\/product\/\S+)?/gi;

// The orders the page's button wrote, and whatever else the customer typed with them.
export function readOrders(text: string): { orders: SiteOrder[]; rest: string } {
  const orders: SiteOrder[] = [];
  const rest = text.replace(/\r\n?/g, "\n").replace(ORDER, (_, size: string | undefined, chest: string | undefined, code: string) => {
    const label = size?.trim() ?? "";
    const unsure = /^not sure\b/i.test(label);
    orders.push({ code: code.trim(), size: label && !unsure ? label : null, unsure, chest: typedChest(chest ?? "")?.inches });
    return "\n";
  });
  return { orders, rest: rest.replace(/\s*\n\s*/g, "\n").trim() };
}

// What the customer typed: without the English our own buttons write, whatever language they speak, and without links.
export function withoutPageText(text: string): string {
  return readOrders(text)
    .rest.replace(/\bassalam o alaikum, (?:I have a question about [^\n]*?, code \S+|do you have [^\n]*?\?)/gi, " ")
    .replace(/\bhttps?:\/\/\S+/gi, " ")
    .trim();
}

// What they searched for, asked in the chat: the bot shows the pieces and the team checks the rest.
export function searchChatHref(whatsappNumber: string, search: string): string | null {
  return waLink(whatsappNumber, `Assalam o Alaikum, do you have ${search.trim()}?`);
}

// Asks the bot about an order; it knows the orders of the chat it is asked in.
export const trackText = (number: string): string => `Assalam o Alaikum, where is my order${number ? ` #${number}` : ""}?`;

export function shopChatHref(whatsappNumber: string): string | null {
  return whatsappNumber ? `https://wa.me/${whatsappNumber}` : null;
}
