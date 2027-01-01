// Chat memory for the agent: recent turns (so "aur koi colour?" or "pehle wala" make sense),
// the long-term summary, and which products this customer has already been shown.

import { productsByCode } from "../catalog/codes";
import type { CatalogItem } from "../catalog/search";
import { productLabel } from "../catalog/styles";
import type { SentAs } from "../conversations/sent-as";
import { hideAccounts, hidePrivate, speaksOfAccount } from "../orders/accounts";
import { productHref } from "../storefront/types";

export type StoredMessage = {
  id: string;
  direction: "inbound" | "outbound";
  source: "customer" | "agent" | "human" | "system";
  contentType: "text" | "image";
  text: string | null;
  // The customer's, when it wasn't typed: `text` is then what they said or wrote with it, if any.
  sentAs?: SentAs;
  mediaPath: string | null;
  occurredAt: string;
  // The shop's messages: "pending" until the gateway reports them "sent" or "failed". Empty for the customer's.
  deliveryState?: "pending" | "sent" | "failed" | null;
};

export type HistoryLine = { role: "customer" | "assistant" | "owner"; text: string };

// Only what reached the customer counts as said, shown or named (the model's history, the cards just sent, the pieces
// named lately). A failed message never arrived. One still pending when the customer writes again was never confirmed:
// the gateway reports a turn's deliveries before it hands over the chat's next message.
export function deliveredMessages(messages: readonly StoredMessage[]): StoredMessage[] {
  return messages.filter((message) => message.direction === "inbound" || (message.deliveryState !== "failed" && message.deliveryState !== "pending"));
}

// Support alerts written before they were tagged as "system" messages.
const LEGACY_ALERT = /^Customer wants to talk to a person/;
const PRODUCT_PATH = /^products\/([0-9a-f-]{36})\//;
// The bot's own links (on cards and suggestions) are written by code; the model sees that one was there, not the
// address, so it has nothing to copy into a reply.
const LINK = /\bhttps?:\/\/\S+/gi;

// The size chart in one of our messages (size-chart.ts), with the line above it and the one that asks for the chest too.
const SIZE_CHART = /(?:[^\n]*:\n)?```Size {2}[^`]*```(?:\n[^\n]*"L, chest 42"[^\n]*)?/g;

// "[sent a photo] ye wali hai?", "[voice note] bhai hoodie hai?".
function howItCame({ contentType, sentAs, text }: StoredMessage): string {
  if (contentType === "image") return sentAs === "video" ? "[sent a video]" : "[sent a photo]";
  if (sentAs === "voice") return text ? "[voice note]" : "[sent a voice note nobody could make out]";
  return sentAs ? `[sent a ${sentAs} that didn't open]` : "";
}

// "Meezan Bank", and the number in the next message: does one of those the team wrote in a row speak of an account?
function typedAccount(messages: readonly StoredMessage[], index: number): boolean {
  const ours = (at: number) => messages[at]?.source === "human";
  let [from, to] = [index, index];
  while (ours(from - 1)) from -= 1;
  while (ours(to + 1)) to += 1;
  return messages.slice(from, to + 1).some(({ text }) => speaksOfAccount(text ?? ""));
}

export function historyFromMessages(messages: readonly StoredMessage[], excludeId?: string): HistoryLine[] {
  const lines: HistoryLine[] = [];
  for (const [index, message] of messages.entries()) {
    if (message.id === excludeId || message.source === "system") continue;
    const text = message.text?.trim() ?? "";
    if (LEGACY_ALERT.test(text)) continue;
    if (message.direction === "inbound") {
      lines.push({ role: "customer", text: [howItCame(message), text].filter(Boolean).join(" ") });
    } else if (message.source === "human") {
      lines.push({ role: "owner", text: hideAccounts(text, typedAccount(messages, index)) || "[sent a photo]" });
    } else if (message.contentType === "image") {
      // Product cards: the caption (name/price/sizes) is what the customer saw.
      lines.push({ role: "assistant", text: `[product photo] ${text.replace(LINK, "[link]").replace(/\n+/g, " | ")}` });
    } else if (text) {
      // A list of pieces: their numbers and names; prices and sizes are in the product data.
      const { words, cards } = readCards(hidePrivate(text).replace(SIZE_CHART, "[size chart]"));
      const list = cards.length ? `[product list: ${cards.map((card) => card.split("\n")[0]).join("; ")}]` : "";
      lines.push({ role: "assistant", text: [words.replace(LINK, "[link]"), list].filter(Boolean).join(" ") });
    }
  }
  return lines;
}

// The products whose card (photo or text) went out, oldest first.
export function shownProductIds(messages: readonly StoredMessage[], productIdByName: ReadonlyMap<string, string> = new Map()): string[] {
  return [...new Set(messages.flatMap((message) => (message.direction === "outbound" ? cardsIn(message, productIdByName) : [])))];
}

// Products without a photo go out as text (compose.ts): "*Name (Colour)*\nPrice: …", several as one numbered list
// ("1. *Name*…"), under the words that point at them. What stands below them is code's too.
const TEXT_CARD = /^(?:\d\.\s)?\*([^*\n]{1,160})\*\n(?:Price|Qeemat|قیمت):([^\n]*)/;

// One of our messages taken apart: what the bot said in it, its cards, and the line below them.
export function readCards(text: string): { words: string; cards: string[]; below: string; numbered: boolean } {
  const blocks = text.split(/\n{2,}/).map((block) => block.trim());
  const isCard = blocks.map((block) => TEXT_CARD.test(block));
  const first = isCard.indexOf(true);
  if (first < 0) return { words: text, cards: [], below: "", numbered: false };
  return {
    words: blocks.slice(0, first).join("\n\n"),
    cards: blocks.filter((_, index) => isCard[index]),
    below: blocks.slice(isCard.lastIndexOf(true) + 1).join("\n\n"),
    numbered: /^1\.\s/.test(blocks[first]!),
  };
}

// What a card can name its product by, the surest first: the link to its page, its label (with the colour) and price
// ("Lacoste Tracksuit" is three pieces at three prices), its label, and, when no other product has that name, its plain
// name (cards from before colours were added to them).
export function cardNameIndex(catalog: readonly CatalogItem[]): Map<string, string> {
  const named = new Map<string, number>();
  for (const product of catalog) named.set(product.name, (named.get(product.name) ?? 0) + 1);
  const index = new Map<string, string>();
  for (const product of catalog) {
    index.set(productHref(product.sku), product.id);
    index.set(`${productLabel(product)}\n${product.pricePkr}`, product.id);
    index.set(productLabel(product), product.id);
    if (named.get(product.name) === 1 && !index.has(product.name)) index.set(product.name, product.id);
  }
  return index;
}

function productOfCard(card: string, index: ReadonlyMap<string, string>): string | undefined {
  const [, name = "", price = ""] = card.match(TEXT_CARD) ?? [];
  return index.get(card.match(PRODUCT_LINK)?.[0] ?? "") ?? index.get(`${name}\n${price.replace(/\D/g, "")}`) ?? index.get(name);
}

// The products a message shows, in the order they stand in it.
function cardsIn(message: StoredMessage, productIdByName: ReadonlyMap<string, string>): string[] {
  const photoProduct = message.mediaPath?.match(PRODUCT_PATH)?.[1];
  return photoProduct ? [photoProduct] : readCards(message.text ?? "").cards.flatMap((card) => productOfCard(card, productIdByName) ?? []);
}

// What was said since the last picture they sent, opened or not: that put a piece of its own under discussion.
export function sinceTheirPicture(messages: readonly StoredMessage[]): StoredMessage[] {
  return messages.slice(messages.findLastIndex(({ direction, contentType, sentAs }) => direction === "inbound" && (contentType === "image" || sentAs === "photo" || sentAs === "video")) + 1);
}

// The bot's last `turns` replies (not the owner's), and the messages of each, newest first.
export function lastReplies(messages: readonly StoredMessage[], turns: number): StoredMessage[][] {
  const replies: StoredMessage[][] = [];
  let inBotTurn = false;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!;
    if (message.direction === "inbound") {
      if (inBotTurn && replies.length >= turns) break;
      inBotTurn = false;
      continue;
    }
    if (message.source !== "agent") continue;
    if (!inBotTurn) replies.push([]);
    inBotTurn = true;
    replies.at(-1)!.push(message);
  }
  return replies;
}
const lastBotMessages = (messages: readonly StoredMessage[], turns: number): StoredMessage[] => lastReplies(messages, turns).flat();

// The bot's messages in its last reply, newest first.
export function lastReplyMessages(messages: readonly StoredMessage[]): StoredMessage[] {
  return lastBotMessages(messages, 1);
}

// Products whose card (photo or text) went out in the bot's last `turns` replies, newest first.
export function recentCardProductIds(messages: readonly StoredMessage[], productIdByName: ReadonlyMap<string, string>, turns = 2): Set<string> {
  // Newest first, so a list is read from its end.
  return new Set(lastBotMessages(messages, turns).flatMap((message) => cardsIn(message, productIdByName).reverse()));
}

// Product names in bold (*Name*, the way code writes them) and the suggestion list's lines ("• Name – Rs 2,450").
const BOLD_NAME = /\*([^*\n]{2,160})\*/g;
const SUGGESTED_NAME = /^•\s*(.+?)\s+–\s/gmu;

// Products by their label ("cambric straight trouser (black)") and plain name, in lower case. A plain name shared by
// several colours lists all of them; a name with its colour only that one.
function productsByLabel(catalog: readonly CatalogItem[]): Map<string, string[]> {
  const byLabel = new Map<string, string[]>();
  const add = (key: string, id: string) => byLabel.set(key, [...(byLabel.get(key) ?? []), id]);
  for (const product of catalog) {
    const label = productLabel(product).toLowerCase();
    add(label, product.id);
    if (product.name.trim().toLowerCase() !== label) add(product.name.trim().toLowerCase(), product.id);
  }
  return byLabel;
}

// The pieces the bot's last reply suggested ("• Name – Rs …"), in the order listed: right after that list, "inki pics
// bhejo" asks for these, not for the card above it. By the link beside it, else by a name that only one product has.
export function lastSuggestedProductIds(messages: readonly StoredMessage[], catalog: readonly CatalogItem[]): string[] {
  const byLabel = productsByLabel(catalog);
  const ids: string[] = [];
  for (const message of lastBotMessages(messages, 1).reverse()) {
    for (const line of (message.text ?? "").split("\n")) {
      const name = [...line.matchAll(SUGGESTED_NAME)][0]?.[1];
      if (!name) continue;
      const linked = linkedIn(line, catalog);
      const found = linked.length ? linked : (byLabel.get(name.trim().toLowerCase()) ?? []);
      if (found.length === 1 && !ids.includes(found[0]!)) ids.push(found[0]!);
    }
  }
  return ids;
}

const PRODUCT_LINK = /\/product\/[^\s?#]+/g;
const linkedIn = (text: string, catalog: readonly CatalogItem[]) => productsByCode([...text.matchAll(PRODUCT_LINK)].map(([link]) => link).join(" "), catalog, 6).map(({ id }) => id);

// The pieces a message of ours shows or names: by the link to their page, else by name.
export function productsInBotText(text: string, catalog: readonly CatalogItem[]): string[] {
  const linked = linkedIn(text, catalog);
  if (linked.length) return linked;
  const { cards } = readCards(text);
  const index = cards.length ? cardNameIndex(catalog) : undefined;
  const carded = cards.flatMap((card) => productOfCard(card, index!) ?? []);
  if (carded.length) return carded;
  const byLabel = productsByLabel(catalog);
  return [...new Set([...text.matchAll(BOLD_NAME), ...text.matchAll(SUGGESTED_NAME)].flatMap((match) => byLabel.get(match[1]!.trim().toLowerCase()) ?? []))];
}

// What the bot's last replies said besides their cards.
export const wordsOfLastReplies = (messages: readonly StoredMessage[], turns: number): string[] =>
  lastBotMessages(messages, turns).flatMap(({ mediaPath, text }) => (mediaPath ? [] : [readCards(text ?? "").words])).filter(Boolean);

// The pieces the last reply's own words name, its cards and suggestions aside: "*BDG Hoodie* mein L available hai.
// Order kar dein?".
export function namedInLastWords(messages: readonly StoredMessage[], catalog: readonly CatalogItem[]): Set<string> {
  const words = wordsOfLastReplies(messages, 1).filter((text) => !/^•/m.test(text));
  return new Set(words.flatMap((text) => productsInBotText(text, catalog)));
}

// Products the bot named or linked in its last `turns` replies (cards, text and suggestions): not suggested again right
// away. A plain name shared by several colours counts for all of them; a name with its colour only for that one.
export function recentlyNamedProductIds(messages: readonly StoredMessage[], catalog: readonly CatalogItem[], turns = 2): Set<string> {
  const byLabel = productsByLabel(catalog);
  const index = cardNameIndex(catalog);
  const ids = new Set<string>();
  for (const message of lastBotMessages(messages, turns)) {
    // A card is about one piece, also when others share its name.
    const carded = cardsIn(message, index);
    for (const id of carded) ids.add(id);
    const { words, below } = readCards(message.text ?? "");
    const text = carded.length ? (message.mediaPath ? "" : `${words}\n${below}`) : (message.text ?? "");
    for (const match of [...text.matchAll(BOLD_NAME), ...text.matchAll(SUGGESTED_NAME)]) {
      for (const id of byLabel.get(match[1]!.trim().toLowerCase()) ?? []) ids.add(id);
    }
    for (const id of linkedIn(text, catalog)) ids.add(id);
  }
  return ids;
}

const ROLE_LABEL: Record<HistoryLine["role"], string> = { customer: "Customer", assistant: "You", owner: "Shop team member" };

// One chat message stays on one line, and prompt delimiters are removed, so a customer can't forge
// a "Shop team member:" line or close the <customer_message> block from inside their text.
export function flattenUntrusted(text: string): string {
  return text
    .replace(/<\/?\s*customer_message\s*>/gi, " ")
    .replace(/\s*[\r\n]+\s*/g, " / ")
    .trim();
}

// Newest lines win when the chat is long; each line is capped so one essay can't crowd out the rest.
export function formatHistory(lines: readonly HistoryLine[], maxChars = 3_500): string {
  const rendered: string[] = [];
  let used = 0;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]!;
    const flat = flattenUntrusted(line.text);
    const text = flat.length > 400 ? `${flat.slice(0, 400)}…` : flat;
    const entry = `${ROLE_LABEL[line.role]}: ${text}`;
    if (used + entry.length > maxChars) break;
    rendered.unshift(entry);
    used += entry.length + 1;
  }
  return rendered.join("\n");
}
