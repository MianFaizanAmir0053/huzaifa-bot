import { z } from "zod";
import type { PieceTopic } from "../agent/follow-ups";
import { SHOP_TOPICS, type ShopTopic } from "../agent/shop-topics";
import { LOOKS, type Look } from "../catalog/looks";
import { hasUnknownColour, type CatalogItem } from "../catalog/search";
import { grants, type Wish } from "../catalog/wishes";

// What the bot couldn't answer. It is kept with the run that answered the message (agent_runs.candidate_scores.unanswered),
// so no migration is needed, and /admin/questions lists it (list.ts).

// How a piece is cut, by the part that is asked for: who writes "round neck" has answered "collar hai?" too.
export const PARTS = {
  neck: ["collar", "roundneck", "vneck", "highneck"],
  hood: ["hood"],
  zip: ["halfzip", "fullzip"],
  sleeves: ["fullsleeves", "halfsleeves", "sleeveless"],
  fit: ["slim", "skinny", "straight", "baggy", "bootcut"],
} as const satisfies Record<string, readonly Look[]>;
export type Part = keyof typeof PARTS;
export const isPart = (topic: string): topic is Part => topic in PARTS;
const partOf = (look: Look): Part => (Object.keys(PARTS) as Part[]).find((part) => (PARTS[part] as readonly Look[]).includes(look))!;

export const TOPICS = [
  "neck", "hood", "zip", "sleeves", "fit", "colour", "fabric", "original", "measurements", "wearer", "photos",
  "discount", "bulk", "delivery", "payment", "returns", "address", "other",
] as const;
export type Topic = (typeof TOPICS)[number];
// Each of theirs is one of these.
type Covered = Part | PieceTopic | ShopTopic extends Topic ? true : never;
const covered: Covered = true;
void covered;

const MAX_ITEMS = 6;
const MAX_PIECES = 5;

// `want`: what they asked for ("collar", "black"); of "other", the question in the AI's words. `skus`: the pieces it was
// about, or that were shown for it, as far as nobody wrote it down for them.
export const UnansweredSchema = z.object({ topic: z.enum(TOPICS), want: z.string().max(300).optional(), skus: z.array(z.string().max(80)).max(MAX_PIECES).default([]) });
export type Unanswered = z.infer<typeof UnansweredSchema>;

// A broken one, or one of a later version, is left out.
export const readUnanswered = (value: unknown): Unanswered[] => (Array.isArray(value) ? value.flatMap((one) => UnansweredSchema.safeParse(one).data ?? []) : []);

const skusOf = (pieces: readonly CatalogItem[]) => [...new Set(pieces.map(({ sku }) => sku))].slice(0, MAX_PIECES);

// A wish that nobody wrote down for some of the pieces. A brand always stands in the name.
export function unwritten(wish: Wish, pieces: readonly CatalogItem[]): Unanswered[] {
  const open = pieces.filter((piece) => grants(piece, wish) === undefined);
  if (!open.length || wish.kind === "brand") return [];
  if (wish.kind === "fabric") return [{ topic: "fabric", want: wish.options.join(" or "), skus: skusOf(open) }];
  const parts = [...new Set(wish.options.map(({ look }) => partOf(look)))];
  return parts.map((part) => ({ topic: part, want: wish.options.filter(({ look }) => partOf(look) === part).map(({ look, not }) => `${not ? "no " : ""}${LOOKS[look].short}`).join(" or "), skus: skusOf(open) }));
}

export function colourless(pieces: readonly CatalogItem[], want?: string): Unanswered[] {
  const open = pieces.filter(hasUnknownColour);
  return open.length ? [{ topic: "colour", ...(want ? { want } : {}), skus: skusOf(open) }] : [];
}

export const askedOf = (topic: PieceTopic | ShopTopic, pieces: readonly CatalogItem[] = []): Unanswered => ({ topic, skus: skusOf(pieces) });

// Long numbers are phones and accounts: none of them belongs in a list of questions.
const withoutNumbers = (text: string) => text.replace(/\+?\d[\d\s-]{6,}\d/g, "…");

// A question the AI handed to the team, in its own words: "Asks whether the jacket is waterproof". Not where an order
// stands, nor a payment: no answer written once would do for these.
const ASKS = /^\s*(?:the\s+)?(?:customer\s+)?(?:asks?|asked|asking|wants?\s+to\s+know|question)\b/i;
const OF_ONE_ORDER = /\b(?:their|his|her|my|the|this|an?|placed|last|previous)\s+(?:\w+\s+)?(?:order|parcel|payment|refund|booking)\b|\border\s+(?:status|#?\d+|number|update)|\btracking\b|\b(?:for|to\s+(?:talk|speak)\s+(?:to|with))\s+(?:a|the)\s+(?:person|human|owner|manager|team|call)\b|\bcall\s+(?:back|them|him|her|me)\b/i;
export function inTheirWords(reason: string): Unanswered[] {
  const words = withoutNumbers(reason.replace(/\s*\(AI unavailable\)\s*$/i, "").replace(/\s+/g, " ").trim()).slice(0, 300);
  return ASKS.test(words) && !OF_ONE_ORDER.test(words) ? [{ topic: "other", want: words, skus: [] }] : [];
}

// What the team was called in for, as it stands in its request: the rules name the shop's own topics there.
const OF_SHOP_INFO = /^Asks about (.+) \(not filled in under Shop info\)$/;
export function fromReason(reason: string): Unanswered[] {
  const named = OF_SHOP_INFO.exec(reason.trim())?.[1];
  const topics = named ? SHOP_TOPICS.filter((topic) => named.split(" and ").includes(topic)) : [];
  return topics.length ? topics.map((topic) => askedOf(topic)) : inTheirWords(reason);
}

// Each topic once, with all the pieces it is about.
export function together(items: readonly Unanswered[]): Unanswered[] {
  const joined: Unanswered[] = [];
  for (const item of items) {
    const same = item.topic === "other" ? undefined : joined.find(({ topic }) => topic === item.topic);
    if (!same) joined.push({ ...item });
    else {
      same.skus = [...new Set([...same.skus, ...item.skus])].slice(0, MAX_PIECES);
      if (item.want && !same.want?.split(" or ").includes(item.want)) same.want = [same.want, item.want].filter(Boolean).join(" or ").slice(0, 300);
    }
  }
  return joined.slice(0, MAX_ITEMS);
}
