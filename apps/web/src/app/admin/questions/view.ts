import { answerPieceTopics } from "../../../agent/follow-ups";
import { coveredBy, MAX_FACTS, MAX_PICKED, withFacts, type ProductFact } from "../../../catalog/facts";
import type { CatalogItem } from "../../../catalog/search";
import { moment, timeAgo } from "../../../lib/time-ago";
import type { ShopSettings } from "../../../shop/settings";
import { categoryName } from "../../../storefront/types";
import { factIn, isWritten, questionsIn, type Ask, type Place, type Question } from "../../../unanswered/list";
import { TOPICS, type Topic } from "../../../unanswered/record";
import type { QuestionView } from "./types";

// The questions as the page shows them, and what an answer changes in the shop's settings.

const TITLES: Record<Exclude<Topic, "other">, string> = {
  neck: "What neck do they have?",
  hood: "Do they have a hood?",
  zip: "Do they have a zip?",
  sleeves: "What sleeves do they have?",
  fit: "What fit are they?",
  colour: "What colour are they?",
  fabric: "What fabric are they?",
  original: "Are they original?",
  measurements: "What do they measure?",
  wearer: "Who are they made for?",
  photos: "Customers want to see photos",
  discount: "Is there a discount?",
  bulk: "Do you sell in bulk?",
  delivery: "How does delivery work?",
  payment: "How can customers pay?",
  returns: "Can a piece be returned or exchanged?",
  address: "Where is the shop?",
};
const EXAMPLES: Partial<Record<Topic, string>> = {
  neck: "Round neck",
  hood: "No hood",
  zip: "Half zip",
  sleeves: "Full sleeves",
  fit: "Slim fit",
  colour: "Black",
  fabric: "Fleece",
  measurements: "Length 28 inches",
  wearer: "Men",
};
const ABOUT_SHOP = "The shop";
const SHOWN_PIECES = 12;

const titleOf = ({ topic, words }: Pick<Question, "topic" | "words">) => {
  if (topic !== "other") return TITLES[topic];
  const said = (words ?? "").replace(/^(?:the\s+)?customer\s+/i, "");
  return said.charAt(0).toUpperCase() + said.slice(1);
};

// `items`: without the shop's lines, as the settings have them.
export function viewOf(asks: readonly Ask[], items: readonly CatalogItem[], shop: ShopSettings, now = Date.now()): QuestionView[] {
  const catalog = withFacts(items, shop.productFacts);
  const ids = new Map(items.map(({ sku, id }) => [sku, id]));
  return questionsIn(asks, catalog, shop, shop.questionsPutAway).map((question) => {
    const { topic, kind, place, pieces } = question;
    const covers = kind ? categoryName(kind).toLowerCase() : "";
    const count = covers ? coveredBy(items, { covers }).pieces.length : 0;
    const answered = question.asks.find(({ answer }) => answer)?.answer;
    return {
      key: question.key,
      title: titleOf(question),
      about: kind ? categoryName(kind) : place !== "facts" && place !== "photo" && topic !== "other" ? ABOUT_SHOP : null,
      wants: question.wants.map(({ want }) => want),
      customers: question.customers,
      asked: question.asked,
      last: timeAgo(question.lastAt, now),
      place,
      pieces: pieces.slice(0, SHOWN_PIECES).map(({ sku, name }) => ({ sku, name, href: `/admin/products/${ids.get(sku)}` })),
      kind: count ? { covers, count } : null,
      suggestion: answered ? factIn(topic, answered) : null,
      example: EXAMPLES[topic] ?? "",
      asks: question.asks.map(({ at, conversationId, words, answer }) => ({ when: timeAgo(at, now), date: moment(at, new Date(now)), href: `/admin/conversations/${conversationId}`, words, answer })),
    };
  });
}

export const topicOfKey = (key: string): Topic | undefined => TOPICS.find((topic) => topic === key.split(":")[0]);

const sameFact = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// The lines with this answer among them: one that says the same of pieces picked by hand takes these in too.
export function withAnswer(lines: readonly ProductFact[], line: ProductFact): ProductFact[] | string {
  const same = line.covers ? undefined : lines.find((one) => !one.covers && sameFact(one.fact, line.fact));
  const also = same ? [...new Set([...same.also, ...line.also])] : [];
  if (same && also.length <= MAX_PICKED) return lines.map((one) => (one === same ? { ...one, also, except: one.except.filter((sku) => !line.also.includes(sku)) } : one));
  return lines.length < MAX_FACTS ? [...lines, line] : `Not saved: there is room for ${MAX_FACTS} product facts. Remove one on the Product facts page first.`;
}

// Whether the bot can answer the question of these pieces by now.
export const answers = (topic: Topic, items: readonly CatalogItem[], shop: ShopSettings, pieces: readonly CatalogItem[]): boolean => {
  const ids = new Set(pieces.map(({ id }) => id));
  return topic === "other" || withFacts(items, shop.productFacts).filter(({ id }) => ids.has(id)).every((piece) => isWritten(topic, piece, shop));
};

export type ShopField = Exclude<Place, "facts" | "photo">;
// As long as settings.ts takes them.
const ROOM: Record<ShopField, number> = { address: 400, delivery: 1_200, payment: 800, returns: 800, otherFaq: 3_000 };
const LABELS: Partial<Record<Topic, string>> = { discount: "Discount", bulk: "Bulk orders" };

// The text of Shop info with this answer below what is there.
export function withText(shop: ShopSettings, field: ShopField, topic: Topic, answer: string): ShopSettings | string {
  const written = { ...shop, [field]: [shop[field], answer].filter(Boolean).join("\n") };
  // "No, fixed price" alone doesn't tell the bot that it is about a discount.
  const label = LABELS[topic];
  const silent = label && answerPieceTopics([topic as "discount" | "bulk"], { ...written, about: "", otherFaq: answer }, [], ({ name }) => name).unknown.length > 0;
  const text = silent ? [shop[field], `${label}: ${answer}`].filter(Boolean).join("\n") : written[field];
  return text.length <= ROOM[field] ? { ...shop, [field]: text } : "Not saved: that text of Shop info would get too long. Shorten it under Shop info first.";
}
