import { answerPieceTopics, type PieceTopic } from "../agent/follow-ups";
import { deliveryCharge } from "../agent/prompt";
import { answerShopTopics, SHOP_TOPICS, type ShopTopic } from "../agent/shop-topics";
import { readFact } from "../catalog/facts";
import { LOOKS, type Look } from "../catalog/looks";
import { hasUnknownColour, type CatalogItem } from "../catalog/search";
import { fold, isStopWord, tokenize } from "../catalog/vocabulary";
import { looksOf } from "../catalog/words";
import { cashTerms } from "../orders/texts";
import { offersCash, type ShopSettings } from "../shop/settings";
import { isPart, PARTS, type Topic, type Unanswered } from "./record";

// The questions the bot couldn't answer, most asked first. One is gone once the shop's own words answer it: a line in
// /admin/facts, a text in Shop info, a photo. So nobody has to tick off what they answered elsewhere.

// One message with something the bot couldn't answer.
export type Ask = {
  at: string;
  conversationId: string;
  // What the customer wrote; null when it is gone.
  words: string | null;
  // What the team answered them in the chat after that.
  answer: string | null;
  items: Unanswered[];
};

// Questions that somebody put away: what was asked up to then isn't listed any more.
export type Done = { key: string; at: string };

// Where the answer goes: a line in /admin/facts, a photo, a text of Shop info.
export type Place = "facts" | "photo" | ShopTopic | "otherFaq";

export type Piece = { sku: string; name: string; asked: number };

export type Question = {
  // Of this question for as long as it is asked: "neck:sweatshirt".
  key: string;
  topic: Topic;
  // The kind of the pieces it is about, as their category names it.
  kind: string | null;
  // "other": the question itself.
  words: string | null;
  // What they asked for, most wanted first: "collar", "black".
  wants: { want: string; asked: number }[];
  // Different customers, and messages.
  customers: number;
  asked: number;
  lastAt: string;
  // Nobody wrote it down for these yet, the most asked first.
  pieces: Piece[];
  place: Place;
  // The latest first.
  asks: Pick<Ask, "at" | "conversationId" | "words" | "answer">[];
};

const OF_THE_SHOP = new Set<Topic>([...SHOP_TOPICS, "discount", "bulk"]);
const MAX_ASKS = 5;

const placeOf = (topic: Topic): Place =>
  topic === "photos" ? "photo" : topic === "discount" || topic === "bulk" || topic === "other" ? "otherFaq" : (SHOP_TOPICS as readonly string[]).includes(topic) ? (topic as ShopTopic) : "facts";

// Whether the shop's own words say it of a piece by now.
export function isWritten(topic: Topic, piece: CatalogItem, shop: ShopSettings): boolean {
  if (isPart(topic)) {
    const { has, hasNot } = looksOf(piece);
    const looks = PARTS[topic] as readonly Look[];
    // "No collar" alone doesn't say which neck it is, but it is an answer.
    return looks.some((look) => has.has(look) || hasNot.has(look)) || [...has].some((look) => looks.some((one) => LOOKS[look].rulesOut?.includes(one)));
  }
  if (topic === "colour") return !hasUnknownColour(piece);
  if (topic === "photos") return piece.imagePaths.length > 0;
  return !answerPieceTopics([topic as PieceTopic], shop, [piece], ({ name }) => name).unknown.length;
}

// `words`: the delivery charge alone doesn't answer how many days it takes.
const shopSays = (topic: Topic, shop: ShopSettings, words: string | null): boolean =>
  topic === "discount" || topic === "bulk"
    ? !answerPieceTopics([topic], shop, [], ({ name }) => name).unknown.length
    : !answerShopTopics([topic as ShopTopic], shop, deliveryCharge(shop), words ?? "", offersCash(shop) ? cashTerms(shop.codUpToPkr, "en") : "").unknown.length;

// The words of a question that tell it from others: "Asks whether the jacket is waterproof", "asks if jackets are waterproof".
const SAYS_LITTLE = new Set(["ask", "asks", "asked", "asking", "customer", "whether", "if", "about", "know", "want", "wants", "they", "their", "there", "shop", "piece", "product", "be", "been", "was", "were", "will", "would", "could", "should", "from", "at", "by", "also", "its", "one", "more", "than", "when", "where", "question"].map(fold));
const tellingWords = (words: string): Set<string> => new Set(tokenize(words).filter((word) => !isStopWord(word)).map(fold).filter((word) => !SAYS_LITTLE.has(word)));
function alike(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (!a.size || !b.size) return a.size === b.size;
  const shared = [...a].filter((word) => b.has(word)).length;
  return shared / (a.size + b.size - shared) >= 0.6;
}

const MAX_KEY = 200;
export const keyOf = (topic: Topic, kind: string | null, words: string | null): string => (topic === "other" ? `other:${[...tellingWords(words ?? "")].sort().join(" ")}` : [topic, kind].filter(Boolean).join(":")).slice(0, MAX_KEY);
const wordsOfKey = (key: string): Set<string> | null => (key.startsWith("other:") ? new Set(key.slice("other:".length).split(" ").filter(Boolean)) : null);

// `catalog`: with the shop's lines on it (withFacts).
export function questionsIn(asks: readonly Ask[], catalog: readonly CatalogItem[], shop: ShopSettings, done: readonly Done[]): Question[] {
  const bySku = new Map(catalog.map((item) => [item.sku, item]));
  type Open = Question & { people: Set<string>; messages: Set<string>; counts: Map<string, number>; named: Map<string, number>; telling: Set<string> };
  const open = new Map<string, Open>();
  const isDone = (key: string, at: string) => {
    const words = wordsOfKey(key);
    return done.some((one) => {
      if (Date.parse(at) > Date.parse(one.at)) return false;
      const theirs = words && wordsOfKey(one.key);
      return theirs ? alike(theirs, words) : one.key === key;
    });
  };

  const latestFirst = [...asks].sort((a, b) => b.at.localeCompare(a.at));
  for (const ask of latestFirst) {
    for (const { topic, want, skus } of ask.items) {
      const ofShop = OF_THE_SHOP.has(topic);
      if (ofShop && shopSays(topic, shop, ask.words)) continue;
      const about = ofShop ? [] : skus.flatMap((sku) => bySku.get(sku) ?? []);
      // A piece that is gone needs no answer, nor does one that has it by now.
      const unwritten = topic === "other" ? [] : about.filter((piece) => !isWritten(topic, piece, shop));
      if (!ofShop && topic !== "other" && !unwritten.length) continue;
      // Pieces of several kinds make a question of each kind.
      const kinds = unwritten.length ? [...new Set(unwritten.map((piece) => piece.category))] : [null];
      for (const kind of kinds) {
        const words = topic === "other" ? (want ?? "") : null;
        let key = keyOf(topic, kind, words);
        if (isDone(key, ask.at)) continue;
        if (words !== null && !open.has(key)) key = [...open].find(([, one]) => one.topic === "other" && alike(one.telling, tellingWords(words)))?.[0] ?? key;
        let question = open.get(key);
        if (!question) {
          question = { key, topic, kind, words, wants: [], customers: 0, asked: 0, lastAt: ask.at, pieces: [], place: placeOf(topic), asks: [], people: new Set(), messages: new Set(), counts: new Map(), named: new Map(), telling: tellingWords(words ?? "") };
          open.set(key, question);
        }
        const message = `${ask.conversationId} ${ask.at}`;
        if (!question.messages.has(message)) {
          question.messages.add(message);
          question.people.add(ask.conversationId);
          if (question.asks.length < MAX_ASKS) question.asks.push({ at: ask.at, conversationId: ask.conversationId, words: ask.words, answer: ask.answer });
        }
        if (want && topic !== "other") question.named.set(want, (question.named.get(want) ?? 0) + 1);
        for (const { sku, category } of unwritten) if (category === kind) question.counts.set(sku, (question.counts.get(sku) ?? 0) + 1);
      }
    }
  }

  const mostFirst = (counts: ReadonlyMap<string, number>) => [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  return [...open.values()]
    .map(({ key, topic, kind, words, lastAt, place, asks, people, messages, counts, named }) => ({
      key, topic, kind, words, lastAt, place, asks,
      customers: people.size,
      asked: messages.size,
      wants: mostFirst(named).map(([want, asked]) => ({ want, asked })),
      pieces: mostFirst(counts).map(([sku, asked]) => ({ sku, asked, name: bySku.get(sku)!.name })),
    }))
    .sort((a, b) => b.customers - a.customers || b.asked - a.asked || b.lastAt.localeCompare(a.lastAt));
}

// The part of their answer that is the fact: "Ji sir round neck hain" says "Round neck". Else all of it.
export function factIn(topic: Topic, answer: string): string {
  const { looks, fabrics, colours } = readFact(answer);
  const parts = isPart(topic)
    ? (PARTS[topic] as readonly Look[]).flatMap((look) => (looks.has.has(look) ? [LOOKS[look].short] : looks.hasNot.has(look) ? [`no ${LOOKS[look].short}`] : []))
    : topic === "fabric" ? [...fabrics] : topic === "colour" ? [...colours].map((colour) => (colour === "skyblue" ? "sky blue" : colour)) : [];
  const fact = [...new Set(parts)].join(", ");
  return fact ? fact.charAt(0).toUpperCase() + fact.slice(1) : answer;
}

// What the team wrote after a question, if it may be an answer worth keeping. Never one with a phone or account number, or a
// link: those are for that customer alone.
const ANSWER_WITHIN_MS = 24 * 60 * 60 * 1_000;
const PRIVATE = /\d[\d\s-]{5,}\d|https?:|www\.|@/i;
export type Written = { at: string; conversationId: string; text: string | null };
export function answerTo(ask: Pick<Ask, "at" | "conversationId">, written: readonly Written[]): string | null {
  const from = Date.parse(ask.at);
  const said = written
    .filter((one) => one.conversationId === ask.conversationId && Date.parse(one.at) > from && Date.parse(one.at) - from <= ANSWER_WITHIN_MS)
    .sort((a, b) => a.at.localeCompare(b.at))
    .flatMap(({ text }) => text?.trim() || [])
    .slice(0, 2);
  if (!said.length || said.some((text) => PRIVATE.test(text))) return null;
  const words = said.join(" ").replace(/\s+/g, " ").slice(0, 300);
  return tokenize(words).filter((word) => !isStopWord(word)).length ? words : null;
}
