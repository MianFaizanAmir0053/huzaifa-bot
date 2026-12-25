import { randomUUID } from "node:crypto";
import type { BrainResponse, InboundMessage, Language, OutboundAction } from "@huzaifa/contracts";
import { embedImage, embedText, GeminiError } from "../ai/gemini";
import type { AgentRunRecord, BrainRepository } from "../catalog/repository";
import { productsByCode } from "../catalog/codes";
import { hasPhotoWords, narrowPhotoHits, photoWords, type PhotoWords } from "../catalog/photo-words";
import { isAudienceTerm, isGenericTerm, namedAt, nameWords, productsIn, readWords, termScore } from "../catalog/words";
import { browseCatalog, extractFilters, garmentSaid, hasProductIntent, hasSizeInStock, hasUnknownColour, hasUnknownSizes, isInStock, namedParts, productsNamedIn, searchCatalog, searchEach, separateAsks, type CatalogItem, type SearchFilters, type SearchHit, type SearchResult } from "../catalog/search";
import {
  confidentHit,
  confidentPhotoHit,
  MIN_PHOTO_SIMILARITY,
  MIN_SEMANTIC_SIMILARITY,
  photoCandidates,
  semanticQueryFor,
  type PhotoHit,
  type SemanticHit,
} from "../catalog/semantic";
import { onePerStyle, productLabel, styleIndex } from "../catalog/styles";
import { traitsOf } from "../catalog/traits";
import { readOrders, withoutAskedItem, withoutPageText } from "../storefront/chat";
import { ageSize, choiceFor, fitsAge, sizePicker, type SizeChoice } from "../storefront/sizes";
import { DEFAULT_SHOP_SETTINGS, shopStatus, type ShopSettings } from "../shop/settings";
import { AgentRejectedError, policyAmountsOf, runAgent, shopLinks, type AgentResult, type InboundImage } from "./agent";
import { asksAgain, asksForSomethingElse, asksToSeeAgain, composeReply, createProductRefs, formatPrice, orderLine, refFor, type ComposeResult, type DraftReply, type ProductRefs } from "./compose";
import { asksHowToOrder, clearLanguage, detectLanguage, disclosure, fallbackDraft, lateApology, mixesLanguages, openYours, teamTopicLine } from "./fallback";
import { asksForUpper, customerFit, fitLine, needsSize, parseSizeChart, readChest, readWaist, usesChart, withoutChest } from "./fit";
import { answerPieceTopics, asksForPhoto, followUpIn, PIECE_TOPICS, pieceTopicsIn, POINTS_AT, saysOn } from "./follow-ups";
import {
  cardNameIndex,
  deliveredMessages,
  formatHistory,
  historyFromMessages,
  lastReplyMessages,
  lastSuggestedProductIds,
  namedInLastWords,
  wordsOfLastReplies,
  productsInBotText,
  readCards,
  recentCardProductIds,
  recentlyNamedProductIds,
  shownProductIds,
  type StoredMessage,
} from "./memory";
import { AGENT_PROMPT_VERSION, buildTurnContext, deliveryCharge, describeFilters, productLine } from "./prompt";
import { productUrl } from "./links";
import { asksForNumber, inPlace, onlyNumbers, pricedAt, withoutLinks, withoutNumbers } from "./places";
import { answerShopTopics, shopTopicsIn } from "./shop-topics";
import { forTeam, orderReason, readSiteOrder, restForTeam, resumeOrder, saysMore, sentBefore, siteOrderReply, teamLines, withKnownSize, type SiteOrder } from "./site-order";
import { suggestionFor } from "./suggestions";
import { shouldRefreshSummary, summarizeConversation } from "./summary";

export { AGENT_PROMPT_VERSION };

// Explicit requests for a person, caught without AI so a Gemini outage can't hide them. Phrases, not
// single words: "what do you call this colour?" or "pick up in person" must not page the owner.
// Urdu script has no \b; "کالا" (black) must not match "کال" (call).
const HANDOFF_PHRASES = [
  /\b(?:human|real person|insaan|insan)\b/i,
  /\b(?:talk|speak|chat)\s+(?:to|with)\s+(?:a\s+|an\s+|the\s+)?(?:person|someone|some one|owner|manager|staff|agent|representative|team|shopkeeper)\b/i,
  /\b(?:call|ring)\s+me\b|\bgive\s+me\s+a\s+call\b|\bcan\s+(?:you|someone|somebody)\s+call\b|\b(?:want|need)\s+(?:a\s+)?(?:call|phone call)\b/i,
  /\b(?:banday|bande|banda|kisi|owner|malik|manager|staff|shopkeeper)\s+(?:se|say|sy)\s+baat\b/i,
  /\bcall\s+(?:karo|kro|karein|karen|kar\s*do|kr\s*do|kardo|krdo|kijiye|pe|par|mein|me)\b|\bphone\s+(?:karo|kro|karein|karen|kar\s*do|kijiye)\b/i,
  /\bbaat\s+(?:karni|krni|karna|krna|karwa|krwa|karwao|krwao)\s+(?:hai|ha|he|hy|thi)\b/i,
  /(?:انسان|مالک|کسی)\s*سے\s*بات|(?<!\p{L})(?:کال|فون)\s*(?:کریں|کرو|کر\s*دیں|کیجیے)|بات\s*کرنی\s*ہے/u,
];

// "Are you a real person or a bot?" asks what the bot is; it isn't a request for a person.
const ASKS_WHAT_BOT_IS =
  /\b(?:are|r)\s+(?:you|u)\s+(?:a\s+|an\s+)?(?:real\s+)?(?:human|person|insaan|insan|bot|robot|machine)\b(?:\s+or\s+(?:a\s+|an\s+)?(?:real\s+)?(?:bot|robot|human|person|machine))?|\bis\s+(?:this|it)\s+(?:a\s+)?(?:real\s+)?(?:human|person|bot|robot)\b(?:\s+or\s+(?:a\s+)?(?:bot|robot|human|person))?|\b(?:aap|ap|tum)\s+(?:insaan|insan|bot|robot|human)\s+(?:ho|hain|hai|hy)\b/gi;

export function wantsPerson(text: string): boolean {
  const request = text.replace(ASKS_WHAT_BOT_IS, " ");
  return HANDOFF_PHRASES.some((pattern) => pattern.test(request));
}

// Wanting to buy, caught without AI so a buyer still reaches the owner while the AI is down: only the team takes
// orders, AI or not.
const ORDER_INTENT =
  /\b(?:order|buy|purchase|checkout)\b|\b(?:le\s+lunga|le\s+lungi|le\s+lenge|le(?:na|ni)\s+(?:hai|he|hy|h)|khareed\w*|mangwa\w*|mangana)\b|\b(?:final|book|pack)\s*(?:kar|kr)\s*(?:do|de|dein|den|dain|dijiye|lo|lein|o|ein|en)\b|آرڈر|خرید|منگوا/iu;

export function wantsToOrder(text: string): boolean {
  return ORDER_INTENT.test(text);
}

// The words of the order itself ("final kar dein", "le lunga"): no product is looked up by them. Whole phrases, as "le"
// alone is also in names ("Le Printemps Polo").
const ORDER_WORDS =
  /\b(?:order|buy|purchase|checkout)(?:\s+(?:kar|kr)?(?:na|ni|wana)\b)?(?:\s*(?:kar|kr)\s*(?:do|de|dein|den|dain|dijiye|lo|lein|o|ein|en|dun|doon)\b)?|\b(?:final|book|pack|confirm)\s*(?:kar|kr)(?:\s*(?:do|de|dein|den|dain|dijiye|lo|lein|o|ein|en|na|ni|dun|doon))?\b|\ble\s+(?:lunga|lungi|lenge|lein|lo|loon|lun)\b|\ble(?:na|ni)\s+(?:hai|he|hy|h)\b|آرڈر(?:\s*(?:کرنا|دینا|کر\s*دیں|کر\s*دو))?/giu;
export function withoutOrderWords(text: string): string {
  return text.replace(ORDER_WORDS, " ").replace(/\s+/g, " ").trim();
}

// A question about an order they placed, caught without AI too: the bot can't see orders, so the team answers it.
const ORDER_WORD = String.raw`(?:\b(?:order|parcel)\b|آرڈر|پارسل)`;
const STATUS_WORD = String.raw`(?:\b(?:status|track(?:ing)?|kahan|kahaan|kidhar|kab|where|when|update|dispatch(?:ed)?|ship(?:ped)?|deliver(?:ed|y)?|pohanch\w*|pohonch\w*|pahunch\w*|aya|aaya|ayega|aayega|aaega|milega|mila)\b|کہاں|کب|پہنچ|ٹریک|اسٹیٹس|سٹیٹس)`;
const ASKS_ABOUT_ORDER = new RegExp(String.raw`${ORDER_WORD}[^.?!؟\n]{0,40}${STATUS_WORD}|${STATUS_WORD}[^.?!؟\n]{0,40}${ORDER_WORD}|\btrack(?:ing)?\b`, "iu");
// "L size order karna hai, delivery kab tak?" wants to buy: that goes to the team as a buyer, not a status question.
const WANTS_TO_ORDER =
  /\border\s+(?:karna|krna|karni|krni|karwana|krwana|dena|deni|kar\s*(?:do|dein|den|doon|dun)|kr\s*(?:do|dein|den)|place\s+karna)\b|\b(?:want|like|wanna)\s+to\s+order\b|\bplace\s+an?\s+order\b|آرڈر\s*(?:کرنا|دینا|کر\s*دیں)/iu;

// "Mera order kahan hai?", "order status", "track my parcel".
export function asksAboutOrder(text: string): boolean {
  return ASKS_ABOUT_ORDER.test(text) && !WANTS_TO_ORDER.test(text);
}

// More than this many messages from one chat within 60s skips automation (spam or a stuck client).
export const MAX_MESSAGES_PER_MINUTE = 8;
const HISTORY_LIMIT = 16;
// The whole turn must answer well inside the gateway's 45 s wait, cold starts and slow DB included.
const TURN_DEADLINE_MS = 38_000;
// An alert that failed or went unanswered this long is sent again when the customer asks again.
const REALERT_AFTER_MS = 3 * 60 * 60 * 1_000;
// The gateway re-delivers messages it missed while it was down, with their original time; older than this, the
// reply apologises for the wait.
const LATE_REPLY_AFTER_MS = 10 * 60_000;
// Photo search may delay the reply this long at most (embedding the customer's photo, then matching it).
const PHOTO_SEARCH_MS = 6_000;
// Photo matches asked for: more when the caption names the piece, since its words then pick among them.
const PHOTO_HITS = 5;
const PHOTO_HITS_WITH_WORDS = 10;
// Shop photos attached next to the customer's photo for the model to compare (each costs a few hundred tokens).
const REFERENCE_PHOTOS = 2;

export type OrchestratorDependencies = {
  repository: BrainRepository;
  supportChatId: string;
  shop?: ShopSettings;
  // Public URL of a product photo (product-images bucket); cards fall back to text without it.
  publicUrl?: (storagePath: string) => string;
  // Omit to run on rules only (no Gemini key configured).
  agent?: {
    apiKey: string | readonly string[];
    // OpenAI-compatible endpoint; unset for Google's Gemini API.
    baseUrl?: string;
    // Reply writers, preferred first.
    models: readonly string[];
    // Cheaper models for background summaries.
    summaryModels?: readonly string[];
    budgetMs?: number;
    fetchImpl?: typeof fetch;
  };
  // Meaning-based product search (Gemini embeddings + match_products). Omit to use keywords only.
  embeddings?: { apiKey: string | readonly string[]; model: string; fetchImpl?: typeof fetch };
  // Photo search (multimodal Gemini embeddings + match_product_images): finds the products a customer's photo looks
  // like. Omit to leave photos to the reply model alone.
  photoSearch?: { apiKey: string | readonly string[]; model: string; fetchImpl?: typeof fetch };
  // A shop photo (product-images path) for the reply model to compare with the customer's; null to skip it.
  loadProductImage?: (storagePath: string) => Promise<InboundImage | null>;
  loadImage?: (objectPath: string) => Promise<InboundImage | null>;
  // The catalog website's public address, without a trailing slash (APP_BASE_URL). Cards then end with the product's
  // page, suggestions link their products, and the reply may link the catalog. Without it nothing links anywhere.
  siteUrl?: string;
  now?: () => Date;
  // Work to run after the reply is returned (Next's after()); defaults to fire-and-forget.
  defer?: (task: () => Promise<void>) => void;
};

// The owner's WhatsApp alert when the team is needed. Most are buyers, since only the team takes orders, so it names
// the product they want with its code and price from the database.
export function renderSupportAlert(input: {
  chatId: string;
  phoneNumber?: string;
  displayName?: string;
  customerName?: string;
  reason?: string;
  // What it is about, with the size they take in it when the bot knows and the reason doesn't say, or the one it is
  // recorded without.
  pieces: { product: CatalogItem; size?: string; missing?: string }[];
  // The colour they asked for, when it isn't recorded for a piece above.
  colour?: string;
  // Above several pieces: what they have to do with the customer.
  heading?: string;
  // An order from the website's button: every piece with its size.
  order?: SiteOrder;
  lastMessage: string;
}): string {
  const digits = input.phoneNumber ?? (input.chatId.endsWith("@c.us") ? input.chatId.slice(0, -5) : null);
  const lines = [
    input.order ? "New order request from the website" : "A customer needs you",
    `Name: ${input.customerName ?? input.displayName ?? "unknown"}`,
    digits ? `WhatsApp: +${digits} (https://wa.me/${digits})` : "WhatsApp: number hidden by WhatsApp (reply from the bot phone's chat list)",
  ];
  if (input.order) {
    lines.push(...teamLines(input.order).map((line) => `Order: ${line}`));
    if (input.colour) lines.push(`Colour asked for in this chat: ${input.colour} (colours not recorded, please check)`);
    if (input.order.words) lines.push(`Also wrote: "${input.order.words.slice(0, 200)}"`);
  } else {
    if (input.reason) lines.push(`Reason: ${input.reason.slice(0, 160)}`);
    // The price the customer pays: a sale lowers price_pkr itself (the higher "was" price is only for the website).
    const facts = ({ name, sku, pricePkr }: CatalogItem) => `${name} (${sku}), ${formatPrice(pricePkr)}`;
    const [piece, ...others] = input.pieces;
    if (others.length) {
      lines.push(input.heading ?? "Products:");
      lines.push(...input.pieces.map(({ product, size, missing }, index) => `${index + 1}. ${facts(product)}${size ? `, size ${size}` : ""}${hasUnknownSizes(product) ? " (sizes not recorded, please check the shelf)" : missing ? ` (size ${missing} is not in stock by our records)` : ""}`));
    } else if (piece) {
      lines.push(`Product: ${facts(piece.product)}`);
      if (piece.size) lines.push(`Size: ${piece.size}`);
      if (piece.missing) lines.push(`Size ${piece.missing}: not in stock by our records, please check the shelf`);
      if (hasUnknownSizes(piece.product)) lines.push("Sizes: not recorded for this piece, please check the shelf");
    }
    if (input.colour) lines.push(`Colour asked for: ${input.colour} (not recorded, please check)`);
    if (input.lastMessage) lines.push(`Message: "${input.lastMessage.slice(0, 200)}"`);
  }
  lines.push("The bot keeps helping until you reply in that chat; once you reply it steps back. Resume it from the admin when done.");
  return lines.join("\n");
}

function textAction(recipientChatId: string, text: string): OutboundAction {
  return { actionId: randomUUID(), recipientChatId, type: "text", text };
}

function describeError(error: unknown): string {
  if (error instanceof GeminiError) return `agent_${error.kind}${error.status ? `_${error.status}` : ""}`;
  if (error instanceof AgentRejectedError) return "agent_fact_check";
  return "agent_failed";
}

// The task's result, or a timeout error once `ms` have passed (the task is then left to finish unobserved).
function withTimeout<T>(ms: number, task: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new GeminiError(`Timed out after ${ms}ms`, "timeout")), ms);
  });
  return Promise.race([task(), timeout]).finally(() => clearTimeout(timer));
}

// "35 minutes", "about 5 hours", "about 2 days": how long a re-delivered message waited.
function describeWait(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 90) return `${minutes} minutes`;
  const hours = Math.round(minutes / 60);
  return hours < 36 ? `about ${hours} hours` : `about ${Math.round(hours / 24)} days`;
}

type PhotoLookup = {
  // Every product found (best photo each), for the rules fallback's "is it this one?". Put in order by the caption's
  // product words first when it had any (`words`), else by similarity.
  hits: (PhotoHit & { agreement?: number })[];
  words?: PhotoWords;
  // The ones the model is asked to compare.
  candidates: PhotoHit[];
  // Shop photos of the best candidates that loaded in time.
  references: { productId: string; image: InboundImage }[];
  ms: number;
  error?: string;
};

// "kurta, maroon, booti": the caption words photo matches were put in order by.
function describePhotoWords(words: PhotoWords): string {
  return [words.category, words.color, ...words.words].filter(Boolean).join(", ");
}

// The owner (or the support phone) writing to the bot is not a customer conversation.
function isSupportChat(message: InboundMessage, supportChatId: string): boolean {
  if (message.chatId === supportChatId) return true;
  return Boolean(message.phoneNumber && `${message.phoneNumber}@c.us` === supportChatId);
}

// The gateway accepts at most 8 actions a turn (packages/contracts BrainResponseSchema), and more would flood
// the chat. The owner's alert always stays; the suggestions after the cards (`dropFirst`) go first, then the model's
// extra cards, then texts.
const MAX_ACTIONS = 8;
export function capActions(actions: OutboundAction[], chatId: string, dropFirst?: string): OutboundAction[] {
  const result = [...actions];
  const optional = dropFirst ? result.findIndex((action) => action.actionId === dropFirst && action.recipientChatId === chatId) : -1;
  if (result.length > MAX_ACTIONS && optional >= 0) result.splice(optional, 1);
  const lastDroppable = (type: OutboundAction["type"]) => result.findLastIndex((action) => action.recipientChatId === chatId && action.type === type);
  while (result.length > MAX_ACTIONS) {
    const index = lastDroppable("image") === -1 ? lastDroppable("text") : lastDroppable("image");
    if (index === -1) break;
    result.splice(index, 1);
  }
  return result;
}

// The product a handoff reason names ("Wants to order: Ruby Kurta, size S"), so the owner's alert shows the item
// the customer wants even when other cards went out this turn. Only products the model was given this turn (with
// its tool results) count; the longest name wins, so "Ruby Kurta Set" beats "Ruby Kurta". A name with its colour
// ("Cambric Straight Trouser (Black)", or the colour written anywhere in the reason) picks that colour of the design.
function productInReason(reason: string, refs: ProductRefs): CatalogItem | undefined {
  const said = nameWords(reason);
  const named = [...refs.byRef.values()]
    .flatMap((product) => {
      const name = [productLabel(product), product.name].map(nameWords).find((words) => namedAt(said, words) >= 0);
      return name ? [{ product, length: name.join(" ").length }] : [];
    })
    .sort((a, b) => b.length - a.length);
  const longest = named.filter(({ length }) => length === named[0]!.length).map(({ product }) => product);
  return longest.find((product) => namedAt(said, nameWords(product.color ?? "")) >= 0) ?? longest[0];
}

// Every product a reason names, for the size check: one order can hold a hoodie and a pair of jeans.
function productsInReason(reason: string, refs: ProductRefs): CatalogItem[] {
  const said = nameWords(reason);
  return [...refs.byRef.values()].filter((product) => namedAt(said, nameWords(product.name)) >= 0);
}

// "Dono final kar dein": every piece they were shown.
const ALL_OF_THEM = /\b(?:dono+n?|teeno+n?|charo+n?|sab|sabhi|sa+r[aeiy]y?|both|all)\b|دونوں|تینوں|سب|سارے/iu;

// "Bachon ke kapray hain?": of any kind, not only the kind they looked at before.
const ANY_CLOTHES = /\b(?:kap[rd]a?[yeio]+n?|cloth(?:es|ing)|outfits?|collections?|cheez\w*|kuch|every\s?thing|any\s?thing|items?)\b|کپڑ|کلیکشن|چیز|کچھ/iu;

// "Mere liye bhi hoodie?" after a child's jacket.
const FOR_THEMSELVES = /\b(?:mer[aeiy]+|apn[aeiy]+|mujh\w*|ham[aei]r[aeiy]+|khud)\s+(?:ke\s+)?li[ae]?ye?\b|\bfor\s+(?:me|my\s?self|us)\b|(?:میرے|اپنے|ہمارے)\s*لی[ےئ]/iu;

// "Speak English please": the language they ask for by its name.
const NAMES_LANGUAGE = /\b(?:english|urdu|punjabi|pashto|sindhi|hindi|arabic)\b|انگلش|انگریزی|اردو/iu;

// What a message they replied to shows: one of ours by its links and names, any other (the owner's, a status) by a
// code or a full name in it.
function productsInQuote(said: string, catalog: readonly CatalogItem[]): string[] {
  const ours = productsInBotText(said, catalog);
  return ours.length ? ours : [...productsByCode(said, catalog), ...productsNamedIn(said, catalog)].map(({ id }) => id);
}

function firstWith<T>(...lists: (() => readonly T[])[]): T[] {
  for (const list of lists) {
    const found = list();
    if (found.length) return [...found];
  }
  return [];
}

// "Dono", "hoodie aur jeans", "ye bhi": they want more than one piece.
const WANTS_SEVERAL = /\b(?:dono+n?|teeno+n?|charo+n?|sab|sabhi|sa+r[aeiy]y?|both|all|each|aur|and|bhi|also|plus|sath|saath|two|three|[2-9]\s*(?:pcs|pieces?|suits?|hoodies?|shirts?|jeans))\b|[&+,]|دونوں|تینوں|سب|سارے|اور|بھی/iu;

// A handoff that is a sale, as the prompt words its reason ("Wants to order: <item>, size <X>").
const WANTS_TO_ORDER_REASON = /\bwants?\s+to\s+(?:order|buy|purchase|confirm)\b/i;

// The stored product under discussion, unless it was only ever shown or named in replies that never reached the
// customer (`delivered` is `loaded` without those) and they didn't name it themselves (by its code or full name).
function underDiscussion(
  productId: string | null | undefined,
  loaded: readonly StoredMessage[],
  delivered: readonly StoredMessage[],
  catalog: readonly CatalogItem[],
): string | undefined {
  if (!productId) return undefined;
  const undelivered = loaded.filter((message) => !delivered.includes(message));
  const all = Number.POSITIVE_INFINITY;
  if (!recentlyNamedProductIds(undelivered, catalog, all).has(productId) || recentlyNamedProductIds(delivered, catalog, all).has(productId)) return productId;
  const namedByThem = delivered.some(
    (message) => message.direction === "inbound" && [...productsByCode(message.text ?? "", catalog), ...productsNamedIn(message.text ?? "", catalog)].some((product) => product.id === productId),
  );
  return namedByThem ? productId : undefined;
}

export async function processInboundMessage(message: InboundMessage, deps: OrchestratorDependencies): Promise<BrainResponse> {
  const startedAt = Date.now();
  const now = deps.now?.() ?? new Date();
  const { repository } = deps;
  const shop = deps.shop ?? DEFAULT_SHOP_SETTINGS;
  const publicUrl = deps.publicUrl ?? (() => "");
  const siteUrl = deps.siteUrl?.trim().replace(/\/+$/, "") || undefined;

  if (isSupportChat(message, deps.supportChatId)) return { eventId: message.eventId, duplicate: false, actions: [] };

  const ingested = await repository.ingestInbound(message);
  if (ingested.duplicate) {
    // Retried after a lost response: resend what this event produced but never got delivered.
    const replay = await repository
      .replayPendingActions(message.eventId, { customerChatId: message.chatId, supportChatId: deps.supportChatId, publicUrl })
      .catch(() => []);
    // If the owner took over since, only the alert to them may still go out, never the bot's reply.
    const actions = ingested.conversation.state === "human_active" ? replay.filter((action) => action.recipientChatId !== message.chatId) : replay;
    return { eventId: message.eventId, duplicate: true, actions };
  }
  // Paused: the owner is chatting with this customer.
  if (ingested.conversation.state === "human_active") return { eventId: message.eventId, duplicate: false, actions: [] };

  const conversation = ingested.conversation;
  const turnStart = new Date(startedAt - 2_000).toISOString();
  const run: AgentRunRecord = {
    conversationId: conversation.id,
    inboundMessageId: ingested.inboundMessageId,
    promptVersion: AGENT_PROMPT_VERSION,
    model: "rules",
    candidateProductIds: [],
    outcome: "unknown",
    latencyMs: 0,
    diagnostics: {},
  };
  const finish = async (actions: OutboundAction[]): Promise<BrainResponse> => {
    try {
      await repository.saveActions(conversation.id, actions, message.chatId);
    } catch (error) {
      // Still reply: losing the delivery record is better than losing the customer's answer.
      console.error("Saving outbound actions failed", { conversationId: conversation.id, error });
    }
    run.diagnostics = { ...run.diagnostics, actionIds: actions.map((action) => action.actionId) };
    // Diagnostics only; a failed insert must never block the customer's reply.
    await repository.recordAgentRun({ ...run, latencyMs: Date.now() - startedAt }).catch(() => undefined);
    return { eventId: message.eventId, duplicate: false, actions };
  };
  // The owner may start typing while this turn is being prepared; then the bot must step back.
  const ownerTookOver = () => repository.ownerRepliedSince(conversation.id, turnStart).catch(() => false);

  if ((ingested.recentInboundCount ?? 0) > MAX_MESSAGES_PER_MINUTE) {
    run.outcome = "throttled";
    return finish([]);
  }

  const text = message.text?.trim() ?? "";
  const contact = ingested.contact;
  const [loaded, catalog] = await Promise.all([repository.loadRecentMessages(conversation.id, HISTORY_LIMIT), repository.loadCatalog()]);
  // Only what reached the customer: a reply that failed to send, or was never confirmed, is not in the model's history,
  // nor among the cards just sent or the pieces named lately (memory.ts).
  const rows = deliveredMessages(loaded);
  const products = new Map(catalog.map((product) => [product.id, product]));
  // Colours of one design (HZ602-BLA, -IVO, -WHI) are one piece to the customer: one card, the others named on it.
  const styles = styleIndex(catalog);
  const styleOf = styles.styleOf;
  const label = (id: string) => {
    const product = products.get(id);
    return product ? productLabel(product) : id;
  };
  const history = historyFromMessages(rows, ingested.inboundMessageId);
  const status = shopStatus(shop, now);
  const { sizeGuide } = shop.storefront;
  // An order from the website's button (site-order.ts): code answers it and tells the team. Its text was written by the
  // page, so only `words`, what the customer typed with it, are read for anything else.
  const site = readSiteOrder(text, catalog, sizeGuide);
  const words = site ? site.words : text;
  // A message that doesn't show its language (a name and address, "ok") is answered in the chat's language. What our
  // website wrote into it is English whoever sends it.
  const typed = withoutPageText(words);
  const recentCustomerText = history
    .filter((line) => line.role === "customer")
    .slice(-3)
    .map((line) => withoutPageText(line.text.replace(/^\[sent a photo\]/, "")))
    .join(" ");
  const ownLanguage = clearLanguage(typed);
  const chatLanguage = contact?.preferredLanguage ?? clearLanguage(recentCustomerText);
  const detectedLanguage: Language = ownLanguage ?? chatLanguage ?? detectLanguage(typed, "en");
  const namesLanguage = NAMES_LANGUAGE.test(typed);
  const mixed = !ownLanguage && mixesLanguages(typed);
  const wantsHuman = wantsPerson(words);
  const handoffPending = conversation.state === "handoff_requested";
  const hasPhoto = message.type === "image" && Boolean(message.media);
  // Re-delivered after an outage: say sorry for the wait, once — not when a reply already went out after they wrote
  // this (an earlier message of the same backlog got the apology).
  const sentAt = Date.parse(message.occurredAt);
  const waitedMs = now.getTime() - sentAt;
  const late = waitedMs > LATE_REPLY_AFTER_MS && !rows.some((row) => row.direction === "outbound" && row.source !== "system" && Date.parse(row.occurredAt) > sentAt);
  if (late) run.diagnostics = { ...run.diagnostics, lateMinutes: Math.round(waitedMs / 60_000) };

  // Deterministic retrieval first: most turns need no tool call at all. A link in the message (the website's chat
  // button adds the product's page) holds no product words; the product codes are read from the whole text.
  // Their size for uppers, from what they wrote: a chest measurement is looked up in the shop's chart, and is no
  // product word or size number itself.
  const chart = parseSizeChart(sizeGuide);
  const isForKids = (product: CatalogItem) => traitsOf(product).age === "kids";
  const namesKids = (sent: string) => productsInBotText(sent, catalog).some((id) => products.has(id) && isForKids(products.get(id)!));
  const fit = chart ? customerFit(text, rows, chart, { currentId: ingested.inboundMessageId, summary: conversation.summary, wantsToOrder, forKids: namesKids }) : null;
  // The pieces of the message they replied to: "ye L mein hai?" on a card is about that one.
  const quotes = site ? [] : (message.quoted ?? []);
  // "2", "no 3 ki price?" after a numbered list (the one they replied to, else the last reply's) names a piece of it,
  // unless the bot had asked for a number itself. Below a list of kids' pieces stands a question for the age: "2" is
  // still a piece then, "8" the age (fit.ts).
  const listed = (quotes.length ? quotes : lastReplyMessages(rows).map((sent) => sent.text ?? "")).map(readCards);
  const numbered = listed.some((list) => list.numbered) && !listed.some((list) => asksForNumber(list.words));
  const wrote = numbered ? withoutNumbers(words) : words;
  const productText = chart ? withoutChest(wrote) : wrote;
  const plainWords = (said: string) => withoutLinks(said).replace(/\s+/g, " ").trim();
  const searchText = plainWords(productText);
  const productWords = withoutOrderWords(searchText);
  const filters = extractFilters(productWords);
  // The website's chat button wrote the item's name ("Export Jeans (L)"): that is no size of theirs.
  const ownWords = withoutAskedItem(productWords);
  if (filters.size && ownWords !== productWords) filters.size = extractFilters(ownWords).size;
  // "Hoodie L aur jeans 32": each piece asked for, with its own size.
  const asks = separateAsks(productWords);
  const byCode = site ? [] : productsByCode(text, catalog);
  const itemsOf = (ids: Iterable<string>) => [...new Set(ids)].flatMap((id) => products.get(id) ?? []);
  const quoted = itemsOf(quotes.flatMap((said) => productsInQuote(said, catalog))).slice(0, 3);
  // The product under discussion is the first card of an earlier reply, or a piece the customer named by its code. A
  // card that never reached them puts nothing under discussion, unless they named that piece themselves.
  const activeProductId = quoted[0]?.id ?? underDiscussion(conversation.activeProductId, loaded, rows, catalog);
  const cardNames = cardNameIndex(catalog);
  // What the last reply named without a card (its suggestions, a product in its text), for "doosra wala" next.
  const lastNamed = recentlyNamedProductIds(rows, catalog, 1);
  // The pieces some words name: of those in `among` the ones that fit ("nike wali"), else the few in the shop by that name
  // ("vilet wali", from the website or a list).
  const piecesNamed = (parts: readonly SearchFilters[], among: readonly CatalogItem[]): CatalogItem[] => {
    const hits = parts.flatMap((part) => {
      // Not their size: a piece whose sizes aren't recorded would never fit it.
      const what = { ...part, size: undefined };
      const here = searchCatalog(among, what, among.length).matches;
      if (here.some((hit) => hit.tellingWords > 0)) return here;
      const elsewhere = searchCatalog(catalog, what, 5, { styleOf }).matches.filter((hit) => hit.tellingWords > 0);
      return elsewhere.length > 0 && elsewhere.length <= 3 ? elsewhere : here;
    });
    return [...new Set(hits.map((hit) => hit.product))];
  };
  const lastSaid = rows.findLast((row) => row.direction === "inbound" && row.id !== ingested.inboundMessageId)?.text ?? "";
  const productWordsOf = (said: string) => withoutOrderWords(plainWords(withoutAskedItem(readOrders(chart ? withoutChest(said) : said).rest)));
  const namedBefore = namedParts(productWordsOf(lastSaid));
  // What a size on its own is about: the piece they replied to, else the cards of the last reply, else the few pieces its
  // text named or linked, else what they had named themselves ("vilet wali final kar dein" - "kaunsa size?" - "L"), else
  // the cards of the reply before it, else the piece under discussion.
  const lastSent = itemsOf([...recentCardProductIds(rows, cardNames, 1)].reverse());
  const sentBeforeThat = itemsOf([...recentCardProductIds(rows, cardNames)].reverse());
  const inView = firstWith(
    () => quoted,
    () => lastSent,
    () => (lastNamed.size <= 3 ? itemsOf(lastNamed) : []),
    () => piecesNamed(namedBefore, sentBeforeThat),
    () => sentBeforeThat,
    () => itemsOf(activeProductId ? [activeProductId] : []),
  );
  // The ones this message is about: "doosri wali", "3000 wali", or those its words fit. "Ye hoodie L mein hai?" and "bdg
  // wali ki price?" describe a shown piece, they don't look for others; nor do words any name could have ("nice", "koi aur
  // design"), nor in a reply to a piece ones that no product has.
  const placed = firstWith(() => inPlace(words, inView, numbered), () => pricedAt(words, inView));
  let about = placed.length ? placed : inView;
  if (!site && (filters.category || filters.color || filters.text)) {
    const pointed = quoted.length || placed.length || POINTS_AT.test(words) ? about : [];
    const { matches, unmatchedWords } = searchCatalog(pointed, { ...filters, size: undefined, maxPrice: undefined }, pointed.length);
    const fitting = unmatchedWords.length ? [] : matches.filter((hit) => hit.color !== "unknown").map((hit) => hit.product);
    if (fitting.length) {
      about = fitting;
      delete filters.category;
      delete filters.color;
      delete filters.text;
    } else if (about.length && !filters.category && !filters.color) {
      const { terms, unknown } = readWords(catalog, filters.text!);
      if (terms.every((term) => isGenericTerm(term) || (quoted.length > 0 && unknown.includes(term)))) delete filters.text;
    }
  }
  const elsewhere = asksForSomethingElse(searchText.replace(/^\s*(?:aur|and|اور)\s+/iu, "")) || /\b(?:dikh\w*|show|options?)\b|دکھا/iu.test(searchText);
  // "8 saal", "my son is 8" right after kids' pieces is the size for those, as "L" is after others. When none of them comes
  // in it, and before they saw any, it says who the kind of piece they look for is for.
  if (!site && !byCode.length && fit?.ageSaid && !filters.color && !filters.size && !filters.maxPrice && (filters.category ?? "kids") === "kids") {
    const { terms, unknown } = readWords(catalog, filters.text ?? "");
    const whoFor = terms.filter(isAudienceTerm);
    const onlyWho = terms.every((term) => isAudienceTerm(term) || isGenericTerm(term) || unknown.includes(term));
    const seen = new Set([...quoted, ...sentBeforeThat]);
    const theirs = onlyWho && !elsewhere ? about.filter((product) => seen.has(product) && isForKids(product) && whoFor.every((term) => termScore(product, term) > 0)) : [];
    if (theirs.some((product) => fitsAge(product, fit.age!) !== false)) {
      if (theirs.length < about.length) about = theirs;
      filters.size = ageSize(fit.age!);
      delete filters.category;
      delete filters.text;
    } else if (onlyWho) filters.category = "kids";
  }
  // "Zara ki dikhao", "bachon ke liye?" after hoodies: those hoodies, if there are any.
  const forKids = filters.category === "kids" && !ANY_CLOTHES.test(searchText);
  // The kind they named themselves ("jacket", which puffer jackets are too), else the one kind they were shown.
  const askedKind = namedBefore.length === 1 && namedBefore[0]!.category !== "kids" ? namedBefore[0]!.category : undefined;
  const [kind, ...otherKinds] = new Set(askedKind && (forKids || lastSent.length) ? [askedKind] : lastSent.map((product) => product.category));
  if (!site && kind && !otherKinds.length && (forKids || (filters.text && !filters.category))) {
    const what = { ...filters, category: kind, ...(forKids ? { text: ["kids", filters.text].filter(Boolean).join(" ") } : {}) };
    const ofKind = searchCatalog(catalog, { ...what, size: undefined }, 1);
    if (ofKind.matches.length && !ofKind.unmatchedWords.length) Object.assign(filters, what);
  }
  const meansThese = quoted.length || about !== inView ? about : [];
  // What they ask about those pieces ("price?", "aur dikhao", "black mein hai?"), when the message names nothing else.
  const namesOther = Boolean(filters.category || filters.text || filters.maxPrice);
  // "Size chart bhejo": the shop's own chart goes out, even when they were shown nothing yet or name a kind of piece.
  const asksChart = !site && !byCode.length && !hasPhoto && Boolean(sizeGuide.trim()) && !filters.size && !/\p{N}/u.test(words) && followUpIn(words) === "chart";
  const followUp = site || byCode.length || hasPhoto ? undefined : asksChart ? "chart" : !about.length || namesOther ? undefined : filters.color ? "colours" : (followUpIn(words) ?? (placed.length && onlyNumbers(words) ? "this" : undefined));
  if (followUp === "colours" && filters.color && about.every((product) => product.category === about[0]!.category)) filters.category = about[0]!.category;
  const sizeIn = (product: CatalogItem, size: string | undefined): SizeChoice | undefined => {
    const picker = size ? sizePicker(product, sizeGuide) : null;
    return picker ? choiceFor(picker, size!) : undefined;
  };
  // "32" or "34 waist hai meri" right after jeans or trousers.
  if (!site && !byCode.length && !filters.size && !filters.category && !filters.color) {
    const waist = readWaist(productWords);
    if (waist && about.some((product) => sizeIn(product, waist))) {
      filters.size = waist;
      delete filters.text;
    }
  }
  const saysSize = Boolean(filters.size) || (fit !== null && readChest(words, fit.justAsked) !== undefined);
  const wroteBefore = rows.filter((row) => row.direction === "inbound" && row.id !== ingested.inboundMessageId).map((row) => row.text ?? "");
  // "42" or "M kar dein", when the bot asked the size of their order from the website: the order goes on.
  const resumes = !site && !hasPhoto && !wantsHuman && !byCode.length && !filters.category && !filters.color;
  const order = site
    ? withKnownSize(site, fit?.size, sizeGuide)
    : resumes
      ? resumeOrder({
          text,
          earlier: wroteBefore.slice(-5).reverse(),
          lastReply: lastReplyMessages(rows).map((sent) => readCards(sent.text ?? "").words),
          sizes: [filters.size, fit?.size],
          offChart: Boolean(fit && fit.chest !== undefined && !fit.size),
          catalog,
          guide: sizeGuide,
        })
      : null;
  const coded = order ? order.pieces.map((piece) => piece.product) : byCode;
  // Once known, their size filters every upper they ask about; a chest they just gave counts as naming the size.
  if (fit?.size && !filters.size && (asksForUpper(searchText) || (fit.size === fit.chartSize && (productText !== wrote || fit.justAsked)))) filters.size = fit.size;
  if (fit && (fit.size || fit.chest !== undefined)) run.diagnostics = { ...run.diagnostics, fit: { size: fit.size, chest: fit.chest } };
  // Kids' pieces go by the child's age: a size named by it ("size 12"), else the one they said.
  const namedAge = Number(filters.size?.match(/^(\d{1,2})Y?$/)?.[1] ?? 99);
  const childsAge = namedAge <= 18 ? namedAge : fit?.age;
  const ageFor = (product: CatalogItem): number | undefined => (isForKids(product) ? childsAge : undefined);
  const comesIn = (product: CatalogItem): boolean | null | undefined => {
    const age = ageFor(product);
    return age === undefined ? undefined : fitsAge(product, age);
  };
  // Who they shop for, as they last said it ("mere bete ke liye", "ladies"), unless it's now for themselves: pieces for
  // that one come first. An adult's size rules children out.
  const whoFor = FOR_THEMSELVES.test(words) ? [] : firstWith(...[words, ...[...wroteBefore].reverse().slice(0, 5)].map((said) => () => readWords(catalog, productWordsOf(said)).terms.filter(isAudienceTerm)));
  const adultSize = Boolean(filters.size) && namedAge > 18;
  const leansTo = (product: CatalogItem) => whoFor.length > 0 && !(adultSize && isForKids(product)) && whoFor.every((term) => termScore(product, term) > 0);
  const searching = { styleOf, comesIn, leansTo };
  // The size they take in a piece, for links to its page: the one just named, else their letter size for uppers or the
  // child's age, else a waist they named earlier. Only one the piece may still have.
  const wantedSize = (product: CatalogItem): SizeChoice | undefined => {
    const picker = sizePicker(product, sizeGuide);
    if (!picker) return undefined;
    const byWaist = picker.kind === "waist" || picker.measure === "waist";
    const sizesIn = (said: string) => [extractFilters(said).size ?? readWaist(said), ...separateAsks(said).map((ask) => ask.filters.size)];
    const waists = byWaist ? [...wroteBefore].reverse().map(readOrders).flatMap(({ orders, rest }) => [...orders.map((sent) => sent.size), ...sizesIn(withoutOrderWords(withoutAskedItem(rest)))]) : [];
    // "Hoodie L aur sweater M": each piece's own size first.
    const itsOwn = asks
      .flatMap(({ filters: { size, ...what } }) => (size ? searchCatalog([product], what, 1).matches.map((hit) => ({ size, fits: hit.tellingWords })) : []))
      .sort((a, b) => b.fits - a.fits)
      .map(({ size }) => size);
    const age = ageFor(product);
    return [...itsOwn, filters.size, ...asks.map((ask) => ask.filters.size), fit && usesChart(product) ? fit.size : undefined, age === undefined ? undefined : ageSize(age), ...waists].map((size) => size && choiceFor(picker, size)).find(Boolean) || undefined;
  };
  const sizeFor = (product: CatalogItem): SizeChoice | undefined => {
    const choice = wantedSize(product);
    return choice?.state === "gone" || comesIn(product) === false ? undefined : choice;
  };
  // The size they want of a piece that is recorded without it: sold out, or never made in it ("XXXL").
  const missingSize = (product: CatalogItem): string | undefined => {
    const picker = isInStock(product) && !hasUnknownSizes(product) ? sizePicker(product, sizeGuide) : null;
    if (!picker) return undefined;
    const choice = wantedSize(product);
    if (picker.kind === "age") return comesIn(product) === false ? (choice?.label ?? `${ageFor(product)} years`) : undefined;
    return choice ? (choice.state === "gone" ? choice.label : undefined) : filters.size;
  };
  // The pieces an order in words is about, of those they were just shown: by place ("doosri wali"), price or name, the one
  // our last words were about, the one they had asked for ("BDG hoodie hai?" - cards - "order kar dein"); else all.
  const wantsAll = ALL_OF_THEM.test(`${lastSaid} ${words}`);
  const naming = wantsAll ? [] : namedParts(productWords);
  const onlyOne = (pieces: readonly CatalogItem[]) => (pieces.length === 1 && inView.includes(pieces[0]!) ? pieces : []);
  const piecesMeant = (): { pieces: CatalogItem[]; heading: string } => {
    const lastWords = namedInLastWords(rows, catalog);
    const pieces = wantsAll
      ? inView
      : firstWith(
          () => inPlace(words, inView, numbered),
          () => pricedAt(words, inView),
          () => piecesNamed(naming, inView),
          () => onlyOne(inView.filter((product) => lastWords.has(product.id))),
          () => onlyOne(piecesNamed(namedBefore, inView)),
          () => inView,
        );
    return { pieces, heading: pieces.every((product) => inView.includes(product)) ? "They were just shown:" : "They may mean:" };
  };
  // An order right after several cards that says nothing about which: only they can tell.
  const isVague = () => !order && !coded.length && !quoted.length && lastSent.length > 1 && !wantsAll && !naming.length && piecesMeant().pieces.length > 1;
  // "L size chahiye", "32" or "chest 42" right after cards is the customer's size for those pieces, not a new search:
  // it would only find others, as most pieces have no sizes recorded. When none of them comes in it, it is one.
  const onlySize = saysSize && Boolean(filters.size) && !filters.category && !filters.color && !filters.maxPrice && !filters.text && !coded.length && !hasPhoto && !elsewhere && !asksAboutOrder(text);
  const sized = onlySize ? about.flatMap((product) => (isInStock(product) ? { product, label: sizeFor(product)?.label ?? "" } : [])).filter((entry) => entry.label).slice(0, 3) : [];
  if (sized.length) run.diagnostics = { ...run.diagnostics, sized: sized.map(({ product, label: size }) => `${productLabel(product)} ${size}`) };
  // "Aur dikhao", "sasti wali dikhao": more of what they last asked for, none of it shown to them before.
  const below = followUp === "cheaper" ? Math.min(...about.map((product) => product.pricePkr)) - 1 : undefined;
  const moreLike = () => {
    const seen = new Set([...shownProductIds(loaded, cardNames), ...about.map((product) => product.id)]);
    const unseen = catalog.filter((product) => isInStock(product) && !seen.has(product.id));
    const asked = [...wroteBefore].reverse().map((said) => extractFilters(productWordsOf(said))).find((what) => what.category || what.color || what.text);
    const [first] = about;
    const kids = (text?: string) => ["kids", text].filter(Boolean).join(" ");
    // "8 saal" after kids' jackets: more of those first, then whatever else is for that age.
    const wanted: SearchFilters[] = [
      ...(asked?.category === "kids" && about.every((product) => product.category === first!.category) ? [{ ...asked, category: first!.category, text: kids(asked.text) }] : []),
      ...(asked ? [asked] : []),
      { category: first!.category, ...(isForKids(first!) ? { text: kids() } : {}) },
      // Few of each kind are for kids: any other piece for them.
      ...(isForKids(first!) ? [{ category: "kids" }] : []),
    ];
    // The ones recorded in their size come first.
    const size = wantedSize(first!)?.label;
    let found: SearchResult | undefined;
    for (const what of wanted) {
      found = searchCatalog(unseen, { ...what, size: what.size ?? size, maxPrice: below ?? what.maxPrice }, 5, searching);
      if (found.matches.some((hit) => hit.sizeInStock !== false)) return found;
    }
    // Known not to come in their size: no more like it.
    return { ...found!, matches: [] };
  };
  // "Aur colours?": the design's others; none, and its own colour is recorded: other pieces of the kind.
  const designs = new Set(about.map(styleOf));
  const otherColours = () => searchCatalog(catalog.filter((product) => designs.has(styleOf(product)) && !about.includes(product) && isInStock(product)), { category: about[0]!.category }, 5);
  const asksColours = followUp === "colours" && !filters.color;
  const colourways = asksColours ? otherColours() : null;
  const oneColour = asksColours && !colourways!.matches.length && !about.some(hasUnknownColour);
  const more = followUp === "more" || followUp === "cheaper" || oneColour ? moreLike() : null;
  const found = more ?? (colourways?.matches.length ? colourways : null) ?? (sized.length || !hasProductIntent(filters) ? null : asks.length ? searchEach(catalog, asks, 4, searching) : searchCatalog(catalog, filters, 5, searching));
  // None of the kind comes in the child's age: what else there is for them in it.
  const noneForAge = childsAge !== undefined && found !== null && !found.kinds && found.matches.length > 0 && found.matches.every(({ product }) => comesIn(product) === false);
  const forThem = (product: CatalogItem) => isInStock(product) && comesIn(product) !== false && whoFor.every((term) => termScore(product, term) > 0);
  const search = noneForAge ? { ...found, matches: [], alternatives: searchCatalog(catalog.filter(forThem), { category: "kids" }, 3, searching).matches } : found;
  // "Ladies shirt hai?": who they want it for, when the catalog tells.
  const said = search && !search.kinds && !coded.length ? readWords(catalog, searchText) : null;
  const [wearer, ...otherWearers] = said ? said.terms.filter((term) => isAudienceTerm(term) && !said.unknown.includes(term)) : [];
  const audience = wearer && !otherWearers.length ? { who: wearer.value === "women" ? "ladies" : wearer.value, fits: (product: CatalogItem) => termScore(product, wearer) > 0 } : undefined;
  // Another colour of the very design they were shown comes before other designs.
  if (followUp === "colours" && search) search.matches.sort((a, b) => Number(designs.has(styleOf(b.product))) - Number(designs.has(styleOf(a.product))));
  // No piece is recorded in the colour they want, and some have no colour recorded at all.
  const colourToCheck = filters.color && !search?.matches.some((hit) => hit.color === "exact") && (search?.matches.some((hit) => hit.color === "unknown") || about.some(hasUnknownColour)) ? filters.color : undefined;
  // Cards (with or without a photo) the customer got in the last two replies: listed, and marked so the model
  // doesn't send the same card again unasked.
  const recentCards = recentCardProductIds(rows, cardNames);
  // Cards the last two replies sent that never reached the customer (nor reached them earlier): new to them, so never
  // held back or "sent again".
  const deliveredCards = recentCardProductIds(rows, cardNames, Number.POSITIVE_INFINITY);
  const missedCards = new Set([...recentCardProductIds(loaded, cardNames)].filter((id) => !deliveredCards.has(id) && products.has(id)));
  // "Yehi dikha do" right after cards: those cards again (one colour per design), never "they're above". A message
  // naming a product, colour or size asks for something else.
  const asksSame =
    (recentCards.size > 0 || missedCards.size > 0) && !coded.length && !filters.category && !filters.color && !filters.size && !(filters.text && search?.matches.length) && asksToSeeAgain(searchText);
  // Right after a suggestion list, "inki pics bhejo" asks for the pieces it named, which got no card yet; "inko dobara
  // bhejo" (again) still means the cards above it.
  const suggestedNow = asksSame && !asksAgain(searchText) ? lastSuggestedProductIds(rows, catalog).filter((id) => products.has(id)).slice(0, 3) : [];
  // They want to see pieces that have no photo yet: the team sends it. After a list in words, "yehi dikha do" asks for
  // that too, and so does picking one once the bot said that the photos aren't here yet.
  const photoless = (pieces: readonly CatalogItem[]) => pieces.length > 0 && pieces.every((product) => !product.imagePaths.length);
  const wantsPhoto =
    !order && !hasPhoto &&
    (asksForPhoto(words) || (asksSame && !asksAgain(searchText)) || (placed.length > 0 && listed.some((list) => asksForPhoto(`${list.words}\n${list.below}`))));
  const pictured = coded.length ? coded : suggestedNow.length ? itemsOf(suggestedNow) : namesOther && !asksSame ? [] : about;
  const photoWanted = wantsPhoto && !missedCards.size && photoless(pictured) ? pictured.slice(0, 3) : [];
  // Looking for a kind of piece ("hoodies ki pics dikhao"), they first pick one.
  const photosToCome = wantsPhoto && !photoWanted.length && !coded.length && namesOther && photoless((search?.matches ?? []).slice(0, 3).map((hit) => hit.product));
  // What only the team can say about a piece ("original hai?", "last price?", "black mein hai?" of one they were shown),
  // unless the shop wrote it down.
  const topicPieces = photoWanted.length ? photoWanted : coded.length ? coded : namesOther && search?.matches.length ? search.matches.slice(0, 3).map((hit) => hit.product) : about;
  const topics = pieceTopicsIn(words, quoted.length > 0 || (about.length > 0 && POINTS_AT.test(words)));
  // The picture they ask for is on the piece's card: it goes out, also when it's the card they just got (`asksSame`).
  const photosHere = wantsPhoto && !topics.includes("photos") && followUp !== "more" && !missedCards.size && pictured.length > 0 && pictured.length <= 3 && pictured.every((product) => product.imagePaths.length > 0);
  const photoHere = photosHere && !asksSame ? pictured : [];
  const pieceAnswer = answerPieceTopics(order ? [] : topics.filter((topic) => topic !== "photos" || !(photoWanted.length || photosToCome)), shop, topicPieces, productLabel);
  // "Price aur delivery?": the price comes with the piece, so theirs goes out again whatever else they ask.
  const priced = followUp === "price" && !pieceAnswer.unknown.includes("discount") ? about : [];
  const asksItsColour =
    followUp === "colours" && (asksColours || about.length === 1) && about.some(hasUnknownColour) &&
    !search?.matches.some((hit) => hit.color === "exact" || (designs.has(styleOf(hit.product)) && !about.includes(hit.product)));
  const forTeamOnly = [...(photoWanted.length ? ["a photo"] : []), ...pieceAnswer.unknown.map((topic) => PIECE_TOPICS[topic]), ...(asksItsColour ? [filters.color ? `whether it comes in ${filters.color}` : "its colours"] : [])];
  if (followUp) run.diagnostics = { ...run.diagnostics, followUp };
  const overview = browseCatalog(catalog, undefined, 4, { styleOf });
  if (coded.length) run.diagnostics = { ...run.diagnostics, codes: coded.map((product) => product.sku) };
  if (order) run.diagnostics = { ...run.diagnostics, siteOrder: order.pieces.map((piece) => `${piece.product.sku} ${piece.size ?? "-"} ${piece.status}`) };

  // Words the keyword vocabulary didn't know get a meaning-based search, in parallel with the photo download.
  const embeddings = deps.embeddings;
  const searchByMeaning = async (query: string): Promise<SemanticHit[]> => {
    if (!embeddings) return [];
    const vector = await embedText({ apiKey: embeddings.apiKey, model: embeddings.model, text: query, taskType: "RETRIEVAL_QUERY", timeoutMs: 4_000, fetchImpl: embeddings.fetchImpl });
    return repository.matchProducts(vector, 4, MIN_SEMANTIC_SIMILARITY);
  };
  // A product named by its code needs no guessing by meaning.
  const semanticQuery = embeddings && !coded.length ? semanticQueryFor(searchText, filters, search) : null;
  const semanticStarted = Date.now();
  // The customer's photo: for the model to look at, and for photo search (which also works without the model).
  // A catalog without photos has nothing to match: no embedding call until the shop adds some.
  // Nor while the photo-search migration is known to be missing (the repository rechecks every 10 minutes).
  const photoSearch = hasPhoto && catalog.some((product) => product.imagePaths.length > 0) && (repository.photoSearchReady?.() ?? true) ? deps.photoSearch : undefined;
  const imageLoad = hasPhoto && deps.loadImage && (deps.agent || photoSearch) ? deps.loadImage(message.media!.objectPath).catch(() => null) : Promise.resolve(null);
  // Which products the photo looks like (often it's a screenshot of the shop's own post). Similarity only ranks
  // candidates; the model compares their shop photos with the customer's before calling anything the same item.
  const findByPhoto = async (search: NonNullable<OrchestratorDependencies["photoSearch"]>): Promise<PhotoLookup> => {
    const started = Date.now();
    // The caption's product words ("ye maroon kurta hai?") put the close matches in order and rule out the wrong kind of
    // item (catalog/photo-words.ts); similarity alone can't tell them apart.
    const words = photoWords(searchText);
    const narrowing = hasPhotoWords(words);
    try {
      const hits = await withTimeout(PHOTO_SEARCH_MS, async () => {
        const loaded = await imageLoad;
        if (!loaded) throw new Error("photo not loaded");
        const vector = await embedImage({ apiKey: search.apiKey, model: search.model, image: loaded, timeoutMs: 5_000, fetchImpl: search.fetchImpl });
        return repository.matchProductImages(vector, narrowing ? PHOTO_HITS_WITH_WORDS : PHOTO_HITS, MIN_PHOTO_SIMILARITY);
      });
      const known = hits.filter((hit) => products.has(hit.id));
      const ranked = narrowing ? narrowPhotoHits(known, words, products) : known;
      const candidates = photoCandidates(ranked, { ordered: narrowing });
      const loadProductImage = deps.agent ? deps.loadProductImage : undefined;
      // Slow or big shop photos come back null and are skipped: the model then compares by description.
      const references = loadProductImage
        ? (
            await Promise.all(
              candidates.slice(0, REFERENCE_PHOTOS).map(async (hit) => {
                const path = hit.imagePath ?? products.get(hit.id)?.imagePaths[0];
                const loaded = path ? await loadProductImage(path).catch(() => null) : null;
                return loaded ? { productId: hit.id, image: loaded } : null;
              }),
            )
          ).filter((reference) => reference !== null)
        : [];
      return { hits: ranked, ...(narrowing ? { words } : {}), candidates, references, ms: Date.now() - started };
    } catch (error) {
      const reason = error instanceof GeminiError ? `${error.kind}${error.status ? `_${error.status}` : ""}` : error instanceof Error ? error.message : String(error);
      console.warn("Photo search failed; the model looks at the photo alone", { conversationId: conversation.id, error: reason });
      return { hits: [], candidates: [], references: [], ms: Date.now() - started, error: reason };
    }
  };
  const [semanticHits, image, photo] = await Promise.all([
    semanticQuery
      ? searchByMeaning(semanticQuery).catch((error: unknown) => {
          console.warn("Meaning search failed; keywords only", { conversationId: conversation.id, error: error instanceof Error ? error.message : String(error) });
          return [] as SemanticHit[];
        })
      : Promise.resolve([] as SemanticHit[]),
    imageLoad,
    photoSearch ? findByPhoto(photoSearch) : Promise.resolve(null),
  ]);
  if (semanticQuery) {
    run.diagnostics = {
      ...run.diagnostics,
      semantic: { query: semanticQuery, ms: Date.now() - semanticStarted, hits: semanticHits.map((hit) => `${products.get(hit.id)?.name ?? hit.id} ${hit.similarity.toFixed(2)}`) },
    };
  }
  if (photo) {
    run.diagnostics = {
      ...run.diagnostics,
      photo: {
        ms: photo.ms,
        hits: photo.hits.map((hit) => `${label(hit.id)} ${hit.similarity.toFixed(2)}${hit.agreement ? ` fits ${hit.agreement}` : ""}`),
        ...(photo.words ? { words: describePhotoWords(photo.words) } : {}),
        ...(photo.references.length ? { compared: photo.references.length } : {}),
        ...(photo.error ? { error: photo.error } : {}),
      },
    };
  }

  const refs = createProductRefs();
  // A product as the model sees it: named like its card, with its design's other colours in stock.
  const line = (product: CatalogItem, hit?: SearchHit) => productLine(refFor(refs, product), product, hit, styles.otherColours(product));
  // Products the message names by their code come first (P1…): the customer means exactly those. Then the product
  // under discussion, so "M hai is mein?" can't be pinned on a search result; the cards just sent and the items shown
  // before come next.
  const codedIds = new Set(coded.map((product) => product.id));
  // "Bachon ke liye?", "3000 tak?" after a list: those of the list that are, again, as they're the answer.
  const top = namesOther && about.length > 0 && !order && followUp !== "more" ? (search?.matches ?? []).slice(0, 3).map((hit) => hit.product) : [];
  const narrowed = top.every((product) => about.includes(product)) || about.some((product) => !search?.matches.some((hit) => hit.product.id === product.id)) ? top.filter((product) => about.includes(product)) : [];
  const requested = new Set([...codedIds, ...[...priced, ...photoHere, ...narrowed].map((product) => product.id)]);
  const codedLines = coded.map((product) => line(product));
  if (missedCards.size) run.diagnostics = { ...run.diagnostics, undelivered: [...missedCards].reverse().map(label) };
  const ordered = [
    ...new Set([
      ...quoted.map((product) => product.id),
      ...(activeProductId ? [activeProductId] : []),
      // A list in its own order, then the ones before it.
      ...lastSent.map((product) => product.id),
      ...recentCards,
      ...lastNamed,
      ...shownProductIds(rows, cardNames).reverse(),
    ]),
  ].filter((id) => products.has(id) && !codedIds.has(id));
  const shownIds = ordered.slice(0, 6);
  const shownLines = shownIds.map((id) => `${line(products.get(id)!)}${recentCards.has(id) ? " — card just sent" : ""}`);
  // Listed apart, so the model knows the customer hasn't seen them and can still send them.
  const missedItems = onePerStyle(
    [...missedCards].reverse().flatMap((id) => (codedIds.has(id) ? [] : (products.get(id) ?? []))),
    styleOf,
  ).slice(0, 3);
  const missedLines = missedItems.map((product) => line(product));
  // What the customer's photo looks like: this message is about them, so they come right after the shown items.
  const photoItems = (photo?.candidates ?? []).map((hit) => products.get(hit.id)!);
  const photoLines = photoItems.map((product) => line(product));
  const referencePhotos = image ? (photo?.references ?? []).map((reference) => ({ ref: refFor(refs, products.get(reference.productId)!), image: reference.image })) : [];
  const matchLines = (search?.matches ?? []).filter((hit) => !codedIds.has(hit.product.id)).map((hit) => line(hit.product, hit));
  const alternativeLines = (search?.alternatives ?? []).filter((hit) => !codedIds.has(hit.product.id)).map((hit) => line(hit.product, hit));
  const alreadyListed = new Set([
    ...codedIds,
    ...shownIds,
    ...missedItems.map((product) => product.id),
    ...photoItems.map((product) => product.id),
    ...(search?.matches ?? []).map((hit) => hit.product.id),
    ...(search?.alternatives ?? []).map((hit) => hit.product.id),
  ]);
  const semanticItems = onePerStyle(
    semanticHits.map((hit) => products.get(hit.id)).filter((product): product is CatalogItem => product !== undefined && !alreadyListed.has(product.id)),
    styleOf,
  ).slice(0, 3);
  const semanticLines = semanticItems.map((product) => line(product));
  const overviewLines = overview.top.map((product) => line(product));
  const seeAgain = asksSame && !photoWanted.length;
  const suggestedIds = seeAgain ? suggestedNow : [];
  const resend = seeAgain && suggestedIds.length === 0;
  if (resend) run.diagnostics = { ...run.diagnostics, seeAgain: true };
  // The cards it means, in the order they went out, one colour per design: those of the last reply the customer saw any
  // of (its text may have pointed at cards that never arrived), else the cards just sent, else the ones that never
  // arrived. When none of them arrived they go as new cards, never "again".
  const lastReplyArrived = lastReplyMessages(loaded).some((sent) => rows.includes(sent));
  const lastCards = [...recentCardProductIds(lastReplyArrived ? loaded : rows, cardNames, 1)];
  const resendIds = resend && quoted.length ? quoted.map((product) => product.id).reverse() : resend ? (lastCards.length ? lastCards : recentCards.size ? [...recentCards] : [...missedCards]).reverse() : [];
  const resendItems = onePerStyle(
    resendIds.flatMap((id) => products.get(id) ?? []),
    styleOf,
  ).slice(0, 3);
  const resendMissed = resendIds.length > 0 && resendIds.every((id) => missedCards.has(id));
  if (suggestedIds.length) run.diagnostics = { ...run.diagnostics, seeSuggested: suggestedIds.map(label) };
  // Hits put in order by the caption's words keep that order: the first must still be close enough and clearly ahead.
  const photoMatch = confidentPhotoHit(photo?.hits ?? [], { ordered: Boolean(photo?.words) });
  // What the customer asked for themselves: a piece by its code or full name, a confident match for their photo, or the
  // piece under discussion (unless they now look for a kind or colour). Only these may get a card while sold out, which
  // the reply then says; any other sold-out piece is never offered, not even as an alternative (compose.ts).
  const askedFor = new Set(
    [
      ...codedIds,
      ...productsNamedIn(searchText, catalog).map((product) => product.id),
      ...(photoMatch ? [photoMatch.id] : []),
      ...(activeProductId && !filters.category && !filters.color ? [activeProductId] : []),
    ].filter((id) => products.has(id)),
  );

  // The uppers an order is about that still need the customer's size. A customer asking for a person, a bulk order and
  // a customer the team already has are never held up.
  const orderedIn = (reason: string): CatalogItem[] => {
    const named = productsInReason(reason, refs);
    return named.length ? named : coded.length ? coded : piecesMeant().pieces;
  };
  const waitingForSize = (reason: string): CatalogItem[] => {
    if (!fit || wantsHuman || handoffPending || /\b(?:bulk|wholesale)\b/i.test(reason)) return [];
    return orderedIn(reason).filter((product) => needsSize(product, fit)).slice(0, 3);
  };
  // One piece, wanted in a size it doesn't have: they hear which sizes it has before the team is called in.
  const lackingOf = ([product, another]: readonly CatalogItem[]): { product: CatalogItem; size: string } | undefined => {
    const size = product && !another ? missingSize(product) : undefined;
    return size ? { product: product!, size } : undefined;
  };

  // The reply to an order from the website. The model then only answers what the customer typed with it. Nothing of it
  // left to sell: pieces like it follow at once.
  const similar =
    order && order.pieces.every((piece) => piece.status === "sold_out")
      ? suggestionFor({ language: detectedLanguage, cards: coded.slice(0, 1), catalog, exclude: new Set([...codedIds, ...recentCards]), styles, siteUrl })
      : null;
  const orderReply =
    order &&
    [late && lateApology(detectedLanguage), siteOrderReply(order, detectedLanguage, status, similar !== null), ingested.firstContact && disclosure(detectedLanguage)].filter(Boolean).join("\n\n");

  // An answer to the size asked before their order could go to the team: the order goes on.
  const answersSize = Boolean(fit?.justAsked && wantsToOrder(lastSaid) && !asksAboutOrder(lastSaid) && !filters.category && !filters.color && !coded.length);

  // "Order kaise karna hai?": the website is the answer, once its address is known.
  const asksHow = Boolean(siteUrl) && asksHowToOrder(text);
  // A status question is never taken for wanting to order, nor is "bulk order ka rate?".
  const orders = !order && !asksAboutOrder(text) && !asksHow && !pieceAnswer.unknown.includes("bulk") && (wantsToOrder(text) || answersSize);
  const lacking = wantsHuman ? undefined : orders ? lackingOf(orderedIn(text)) : onlySize ? lackingOf(about) : undefined;
  // They want one piece and said their size for it before ("511 mein 32 hai?"): nothing is left to ask.
  const [toOrder, ...alsoToOrder] = orders && !lacking && !wantsHuman && !handoffPending && !isVague() ? orderedIn(text) : [];
  const sizeToOrder = toOrder && !alsoToOrder.length ? sizeFor(toOrder) : undefined;

  let agentResult: AgentResult | undefined;
  let rejected: AgentRejectedError | undefined;
  if (deps.agent && (!order || saysMore(order) || hasPhoto)) {
    const notes: string[] = [];
    if (order)
      notes.push(
        `They sent an order with the website's order button (${teamLines(order).join("; ")}). The shop's answer to it goes out right before yours: "${orderReply?.replace(/\s*\n+\s*/g, " / ")}". Their new message below is only what they typed along with it: answer just that, in one short message. Don't repeat the order or that the team will confirm it, don't call it placed or confirmed, don't ask for a size, send no cards unless they ask to see something, and leave handoff.requested = false unless they need the team for something else (the team is told about the order by itself).`,
      );
    if (ingested.firstContact && !order) notes.push("This is the customer's very first message: briefly mention you're the shop's automated assistant and that they can ask for a person anytime.");
    if (wantsHuman && !handoffPending) notes.push("The customer is asking for a person or a call. The team is being notified automatically: set handoff.requested=true, acknowledge it naturally, and still answer anything else they asked.");
    if (late && !order) notes.push(`They sent this ${describeWait(waitedMs)} ago and are only now getting an answer (the assistant was offline): start your first message with a short apology for the late reply, in their language.`);
    if (quoted.length)
      notes.push(
        `Their new message is a WhatsApp reply to the message that showed ${quoted.map((product) => refFor(refs, product)).join(", ")}: "this one" or "ye wala" in it is ${quoted.length > 1 ? "among those" : "that piece"}. Answer about it.`,
      );
    else if (meansThese.length && !namesOther && !sized.length)
      notes.push(`By its place, price or name among the pieces you showed, they mean ${meansThese.map((product) => refFor(refs, product)).join(", ")}: answer about ${meansThese.length > 1 ? "those" : "that one"}.`);
    if (sized.length) {
      const pieces = sized.map(({ product, label: size }) => ({ ref: refFor(refs, product), size, unknown: sizeFor(product)?.state === "check" }));
      const [first] = pieces;
      const toCheck = pieces.length > 1 ? pieces.filter((piece) => piece.unknown) : [];
      const tagged = pieces.filter((piece) => !toCheck.includes(piece));
      const inLetters = /^\d+$/.test(filters.size!) && first!.size !== filters.size ? ` (size ${first!.size} is the one for a ${filters.size} inch waist)` : "";
      const ordering = wantsToOrder(text);
      const next = answersSize || ordering
        ? `${ordering ? "They want to order it" : "They already said they want it"}, so hand the order over${pieces.length > 1 ? ", if it's clear which one; otherwise ask which" : ""}.`
        : pieces.length > 1
          ? `Then ask which one they want.${siteUrl ? " The system sends the order link of each right after your message: add none yourself." : ""}`
          : siteUrl
            ? `Then give its order link: {{order:${first!.ref}:${first!.size}}}.`
            : "Then ask if they want it.";
      notes.push(
        `Their new message is ${ordering ? "an order with" : "only"} their size, for ${pieces.length > 1 ? "the pieces" : "the piece"} you just showed (${pieces.map(({ ref }) => ref).join(", ")}): it is not a search for others. ${tagged.length ? `Answer about ${pieces.length > 1 ? tagged.map(({ ref }) => ref).join(", ") : "that one"} with ${tagged.map(({ ref, size }) => `{{size:${ref}:${size}}}`).join(" ")}${inLetters}. ` : ""}${toCheck.length ? `The sizes of ${toCheck.map(({ ref }) => ref).join(", ")} aren't recorded: say once, for all of them together and without a size tag, that the team will check their size. ` : ""}${next} Don't search for, show or suggest other pieces instead, even if the sizes aren't recorded.`,
      );
    }
    if (lacking) {
      const ref = refFor(refs, lacking.product);
      notes.push(
        `They want ${ref} in size ${lacking.size}, which it doesn't have: say so and which sizes it has, with {{size:${ref}:${lacking.size}}} and {{sizes:${ref}}}, and ask which of those they want${siteUrl ? `, with its order link {{order:${ref}}}` : ""}. Don't hand the order over yet (handoff.requested = false).`,
      );
    }
    if (sizeToOrder && !sized.length) {
      const check = sizeToOrder.state === "check";
      notes.push(
        `They want to order ${refFor(refs, toOrder!)} and already told you their size for it: ${sizeToOrder.label}. Don't ask for it again: hand the order over now (handoff.requested = true, reason "Wants to order: <item>, size ${sizeToOrder.label}${check ? " (check the size)" : ""}") and say the team will ${check ? "check the size and " : ""}confirm it with them in this chat.`,
      );
    }
    if (photoWanted.length)
      notes.push(
        `They want to see a picture of ${photoWanted.map((product) => refFor(refs, product)).join(", ")}, and there is none here yet: say so in a few words, and that the team will send it in this chat${handoffPending ? "" : ` (handoff.requested = true, reason "Asks for a photo of <item>")`}. Don't send the same list again.`,
      );
    if (photoHere.length)
      notes.push(
        `They want to see a picture of ${photoHere.map((product) => refFor(refs, product)).join(", ")}, and its card has it: send that card in show_products, with a few words like "here it is". Don't say that the team will send one (handoff.requested = false).`,
      );
    if (photosToCome)
      notes.push(
        "They ask for pictures, but these pieces have none here yet: show them in show_products, say in a few words that their photos aren't here yet, and ask which one they like: the team then sends its photo in this chat. Don't hand over yet (handoff.requested = false).",
      );
    if (noneForAge)
      notes.push(
        `They want it for a child of ${childsAge}, and no kids' ${garmentSaid(searchText, filters.category)} the shop has comes in that age: say so in a few words.${search!.alternatives.length ? " The alternatives are other pieces for them, in that age or with sizes the team checks: show those." : ""}`,
      );
    else if (audience && search && !search.matches.length)
      notes.push(
        `They want a ${garmentSaid(searchText, filters.category) ?? "piece"} for ${audience.who}, and the shop has none right now: say so, never "yes".${search.alternatives.length ? ` The alternatives are its other pieces for ${audience.who}: offer those.` : ""}`,
      );
    if (asksChart)
      notes.push(
        `The shop's size chart goes out right before your message: don't repeat it or list its sizes. ${fit?.size ? "Say which size fits them by CUSTOMER SIZE." : "Just ask which size they usually wear, or their chest in inches."}`,
      );
    if (colourToCheck && !forTeamOnly.length)
      notes.push(
        `They ask for ${colourToCheck}, but no piece here is recorded in it and some have no colour recorded: never answer "yes" ("ji bilkul") or "no". Show those by their kind alone ("ye hoodies"), never as "${colourToCheck} hoodies"; say the team will check which ones come in ${colourToCheck}, and ask which one they like and their size.`,
      );
    if (more)
      notes.push(
        more.matches.length
          ? `They want to see ${followUp === "cheaper" ? "cheaper" : oneColour ? "other colours, which this design doesn't have, so other" : "more"} pieces like the ones you showed: the keyword matches are those, none of them shown to them yet. Send up to three in show_products.`
          : `They want to see ${followUp === "cheaper" ? "cheaper" : "more"} pieces like the ones you showed, but there are none they haven't seen: say so and offer another kind.`,
      );
    if (search?.kinds && !wantsToOrder(text)) {
      const missing = search.kinds.filter(({ result }) => !result.matches.length).map(({ asked }) => asked);
      notes.push(
        `They ask for ${search.kinds.length} kinds of pieces in one message (${search.kinds.map(({ asked }) => asked).join(", ")}): answer about every one of them, with at least one card of each that has matches.${missing.length ? ` The shop has no ${missing.join(" or ")} like that right now: say so.` : ""}`,
      );
    }
    const onCards = photosHere && asksForPhoto(words) ? " The photos are on the cards: don't say that the team will send any (handoff.requested = false)." : "";
    if (suggestedIds.length)
      notes.push(
        `The customer asks to see the pieces your last message suggested (${suggestedIds.map((id) => refFor(refs, products.get(id)!)).join(", ")}): send their cards in show_products.${onCards}`,
      );
    else if (resend && resendMissed)
      notes.push(
        `The customer asks to see the items your last reply showed, but those cards never reached them (sending failed): send them in show_products (${resendItems.map((product) => refFor(refs, product)).join(", ")}) as if for the first time. Never say "again" or that they were sent before.`,
      );
    else if (resend)
      notes.push(
        `The customer asks to see the items you just showed again: send their cards again in show_products (one card per design, which names its other colours). Never say they were sent above.${onCards}`,
      );
    const stateNote = handoffPending
      ? "The team was already notified about this customer and will reply in this chat; nobody has replied yet. Keep helping and reassure them; do not request again."
      : "You are answering this customer.";
    const customerLine = [
      contact?.displayName ? `WhatsApp name "${contact.displayName}"` : null,
      contact?.customerName ? `name they gave: ${contact.customerName}` : null,
      contact?.location ? `city: ${contact.location}` : null,
      contact?.preferredLanguage ? `usually writes: ${contact.preferredLanguage}` : null,
    ]
      .filter(Boolean)
      .join(" | ");
    const contextText = buildTurnContext({
      status,
      stateNote,
      systemNote: notes.join(" ") || undefined,
      customerLine: customerLine || "unknown",
      sizeLine: fit ? fitLine(fit) : undefined,
      summary: conversation.summary,
      history: formatHistory(history),
      overview,
      overviewLines,
      codedLines,
      shownLines,
      missedLines,
      searchLabel: search ? describeFilters(search) : "no product words in the message",
      matchLines,
      alternativeLines,
      semanticLines,
      photoLines,
      photoWords: photo?.words ? describePhotoWords(photo.words) : undefined,
      photoRefs: referencePhotos.map((reference) => reference.ref),
      shop,
      // Another message they replied to (their own, the owner's, a status), so the model can tell what "this" is.
      message: quotes.length && !quoted.length ? `(in reply to: "${quotes.join(" / ").slice(0, 300)}") ${words}` : words,
      replyLanguage: namesLanguage ? undefined : { language: detectedLanguage, from: ownLanguage ? "message" : chatLanguage ? "chat" : "start", mixed },
      hasPhoto: Boolean(image),
    });
    // Budget counted from when the request arrived, leaving room for the database writes after.
    const budgetMs = Math.min(deps.agent.budgetMs ?? 30_000, TURN_DEADLINE_MS - (Date.now() - startedAt) - 3_000);
    // Every model call, e.g. "gemini-flash-latest 429 daily quota 612ms": explains slow or rules-only replies.
    const attempts: string[] = [];
    run.diagnostics = { ...run.diagnostics, attempts };
    try {
      agentResult = await runAgent({
        apiKey: deps.agent.apiKey,
        baseUrl: deps.agent.baseUrl,
        models: deps.agent.models,
        shop,
        contextText,
        image,
        referencePhotos,
        catalog,
        refs,
        products,
        chatId: message.chatId,
        publicUrl,
        budgetMs,
        semanticSearch: embeddings
          ? async (query) => (await searchByMeaning(query)).map((hit) => products.get(hit.id)).filter((product): product is CatalogItem => product !== undefined)
          : undefined,
        recentCards,
        customerText: words,
        siteUrl,
        sizeFor,
        orderHandoff: (language) => teamTopicLine("order", language, status),
        styles,
        resend,
        requested,
        askedFor,
        needsChoiceFirst: (reason) =>
          !order && !wantsHuman && WANTS_TO_ORDER_REASON.test(reason) &&
          (isVague() || (productsIn(reason, refs.byRef.values()).length > 1 && ![...wroteBefore.slice(-4), words].some((message) => WANTS_SEVERAL.test(readOrders(message).rest)))),
        needsSizeFirst: (reason) => !order && WANTS_TO_ORDER_REASON.test(reason) && waitingForSize(reason).length > 0,
        lacksSize: (reason) => {
          const found = !order && !wantsHuman && WANTS_TO_ORDER_REASON.test(reason) ? lackingOf(orderedIn(reason)) : undefined;
          return found && { ref: refFor(refs, found.product), size: found.size };
        },
        knownSize: sizeToOrder ? { ref: refFor(refs, toOrder!), name: productLabel(toOrder!), size: sizeToOrder.label } : undefined,
        replyIn: namesLanguage || mixed ? undefined : (ownLanguage ?? chatLanguage),
        askTeam:
          !handoffPending && !wantsHuman && !hasPhoto && forTeamOnly.length
            ? { about: forTeamOnly.join(" and "), promise: photoWanted.length && forTeamOnly.length === 1 ? "that there's no photo here yet and the team will send one in this chat" : undefined, answered: (said) => saysOn(said, pieceAnswer.unknown, asksItsColour ? (filters.color ?? "") : undefined) === "said" }
            : undefined,
        priceOf: priced.length && priced.length <= 3 ? priced.map((product) => refFor(refs, product)) : undefined,
        photoOf: photoHere.length ? photoHere.map((product) => refFor(refs, product)) : undefined,
        pricesKnown: !order && !forTeamOnly.length && !wantsHuman && !topics.includes("discount") && !topics.includes("bulk"),
        comesIn,
        isFor: audience,
        colourToCheck: forTeamOnly.length ? undefined : colourToCheck,
        means: meansThese.length && !namesOther && !filters.color && !more ? meansThese : undefined,
        onAttempt: (attempt) => void attempts.push(`${attempt.model} ${attempt.outcome} ${attempt.ms}ms`),
        fetchImpl: deps.agent.fetchImpl,
      });
      run.model = agentResult.model;
      run.inputTokens = agentResult.inputTokens;
      run.outputTokens = agentResult.outputTokens;
      run.diagnostics = {
        ...run.diagnostics,
        calls: agentResult.calls,
        tools: agentResult.toolCalls,
        issues: agentResult.issues,
        search: search ? describeFilters(search) : null,
        attempts,
      };
    } catch (error) {
      run.errorCode = describeError(error);
      if (error instanceof AgentRejectedError) {
        rejected = error;
        run.diagnostics = { ...run.diagnostics, issues: error.issues };
      }
      console.error("Agent failed; using rules", { conversationId: conversation.id, error: error instanceof Error ? error.message : String(error) });
    }
  }

  // Without the model the rules still hand the team what only the team can do: a question about an order they placed
  // (the bot can't see orders) and wanting to buy (only the team takes orders).
  const asksStatus = !agentResult && !order && asksAboutOrder(text);
  const buying = !agentResult && orders && !lacking;
  const sizeWanted = rejected?.askSize || buying ? waitingForSize(text) : [];
  const asksSizeFirst = !agentResult && Boolean(rejected?.askSize || sizeWanted.length);
  const orderForTeam = buying && !asksSizeFirst;
  // A question about the shop itself (delivery, returns…): the owner's own words, or the team when it isn't filled in.
  // Not when they name a piece by its code or send a photo: that piece comes first.
  const asksShop = !agentResult && (Boolean(order) || (!asksStatus && !buying && !asksSizeFirst && !coded.length && !hasPhoto));
  const shopAnswer = answerShopTopics(asksShop ? shopTopicsIn(words) : [], shop, deliveryCharge(shop));
  const shopUnknown = shopAnswer.unknown.length > 0;
  const asksPiece = !agentResult && !order && !hasPhoto && !asksStatus && !buying && !asksSizeFirst && !shopUnknown && forTeamOnly.length > 0;
  let composed: ComposeResult;
  let language: Language;
  if (agentResult) {
    composed = agentResult.compose;
    language = agentResult.language;
    run.outcome = composed.shownProductIds.length ? "reply_products" : "reply";
  } else {
    language = detectedLanguage;
    const focus = meansThese.length === 1 ? meansThese[0] : products.get(shownIds[0] ?? "");
    const focusRef = focus && refFor(refs, focus);
    const closest = confidentHit(semanticHits);
    const similarProduct = closest ? products.get(closest.id) : undefined;
    const photoProduct = photoMatch ? products.get(photoMatch.id) : undefined;
    const rulesDraft = (): DraftReply => fallbackDraft({
      text,
      language,
      firstContact: Boolean(ingested.firstContact),
      hasPhoto,
      // A handoff the model asked for still goes out when its reply was rejected, so the rules reply says so too.
      wantsHuman: wantsHuman || asksStatus || orderForTeam || shopUnknown || asksPiece || Boolean(rejected?.handoff.requested),
      shopAnswers: [...shopAnswer.known, ...(buying || asksStatus ? [] : pieceAnswer.known)],
      teamTopic: wantsHuman ? undefined : asksStatus ? "order_status" : orderForTeam ? "order" : shopUnknown ? "shop_info" : asksPiece ? (photoWanted.length && forTeamOnly.length === 1 ? "photo" : "piece") : undefined,
      handoffAlreadyPending: handoffPending,
      // "Last price?" has the price already.
      followUp: followUp ? { kind: oneColour ? "one_colour" : followUp === "price" && !priced.length ? "this" : followUp, refs: about.map((product) => refFor(refs, product)) } : undefined,
      colourToCheck,
      noneForAge: noneForAge ? childsAge : undefined,
      photosToCome,
      sizeFirst: asksSizeFirst
        ? { refs: sizeWanted.map((product) => refFor(refs, product)), kids: sizeWanted.length === 1 && !usesChart(sizeWanted[0]!), which: sizeWanted.length > 1 && !wantsAll && naming.length < 2 }
        : undefined,
      lacking: lacking && { ref: refFor(refs, lacking.product), size: lacking.size },
      askFit: fit ? (product) => usesChart(product) && needsSize(product, fit) : undefined,
      status,
      filters,
      search,
      overview,
      refs,
      focusRef,
      sized: sized.map(({ product, label: size }) => ({ ref: refFor(refs, product), label: size })),
      similarRef: similarProduct ? refFor(refs, similarProduct) : undefined,
      photoRef: photoProduct ? refFor(refs, photoProduct) : undefined,
      codedRefs: coded.map((product) => refFor(refs, product)),
      againRefs: (resendItems.length ? resendItems : photoHere).map((product) => refFor(refs, product)),
      againMissed: resendMissed || !resendItems.length,
      suggestedRefs: suggestedIds.map((id) => refFor(refs, products.get(id)!)),
      askedFor,
      website: Boolean(siteUrl),
      late,
    });
    // An order's reply is written already; the rules only add what the shop says about delivery, payment and the like, and
    // that the team reads the rest.
    const teamReadsRest = order && saysMore(order) && (shopUnknown || (!shopAnswer.known.length && forTeam(order).length > 0));
    const draft = order ? { language, messages: [...shopAnswer.known, ...(teamReadsRest ? [restForTeam(language)] : [])], showProducts: [] } : rulesDraft();
    composed = composeReply(
      { draft, chatId: message.chatId, refs, products, publicUrl, recentCards, customerText: words, siteUrl, sizeFor, styles, resend, requested, askedFor, allowedAmounts: policyAmountsOf(shop), allowedLinks: shopLinks(shop) },
      { sanitize: true },
    );
    run.outcome = order ? "reply" : "fallback";
  }

  if (await ownerTookOver()) {
    // Built before the owner started typing: sending it now would talk over them.
    run.outcome = "owner_took_over";
    return finish([]);
  }
  const actions = [orderReply, asksChart ? sizeGuide.trim() : undefined].flatMap((said) => (said ? [textAction(message.chatId, said)] : [])).concat(composed.actions);

  const teamOrder = order && forTeam(order).length ? order : null;
  const handoffRequested = Boolean(teamOrder) || wantsHuman || asksStatus || orderForTeam || shopUnknown || asksPiece || Boolean(agentResult?.handoff.requested) || Boolean(rejected?.handoff.requested);
  // The team hears of every new order, even while it still has to answer this customer about something else.
  const newOrder = teamOrder !== null && !sentBefore(teamOrder, wroteBefore);
  let alertDue = handoffRequested && (conversation.state === "bot_active" || newOrder);
  if (handoffRequested && handoffPending && !newOrder) {
    // Already notified; page again only if that alert failed or has gone unanswered for hours
    // (never just because the lookup failed — that would spam the owner).
    const open = await repository.openHandoff(conversation.id).catch(() => null);
    alertDue = Boolean(open && (open.notificationError || Date.now() - new Date(open.requestedAt).getTime() > REALERT_AFTER_MS));
  }
  if (alertDue) {
    const rulesReason = wantsHuman
      ? "Customer asked for a person"
      : asksStatus
        ? "Asks about their order (AI unavailable)"
        : orderForTeam
          ? "Wants to order (AI unavailable)"
          : shopUnknown
            ? `Asks about ${shopAnswer.unknown.join(" and ")} (not filled in under Shop info)`
            : asksPiece
              ? `Asks about ${forTeamOnly.join(" and ")} (AI unavailable)`
              : "Customer asked for a person";
    const reason = (teamOrder && orderReason(teamOrder)) || agentResult?.handoff.reason.trim() || rejected?.handoff.reason.trim() || rulesReason;
    // What they want: what the reason names; for an order that names nothing, the cards they answered; else what they're
    // looking at now (this turn's cards, then the product under discussion, then recent ones).
    // An order that didn't say which card is about any of them, whichever the model picked.
    const wanted = WANTS_TO_ORDER_REASON.test(reason) && isVague() ? undefined : productInReason(reason, refs);
    const named = productsIn(reason, refs.byRef.values());
    const answersCards = !wanted && !coded.length && !composed.shownProductIds.length && WANTS_TO_ORDER_REASON.test(reason);
    const { pieces: meant, heading } = named.length > 1 ? { pieces: named, heading: undefined } : wanted ? { pieces: [wanted], heading: undefined } : asksPiece ? { pieces: topicPieces, heading: namesOther ? "Shown for it:" : "They were just shown:" } : answersCards ? piecesMeant() : { pieces: [], heading: undefined };
    // Nothing named: what they have in front of them.
    const inFront = meant.length ? [] : firstWith(() => coded, () => itemsOf(composed.shownProductIds), () => inView);
    const interested = [...new Set([...meant.map(({ id }) => id), ...codedIds, ...composed.shownProductIds, ...shownIds])].slice(0, 5);
    // "Black hoodie hai?", then an order: the team looks for the black one.
    const inQuestion = teamOrder ? coded : meant;
    const colourAsked = inQuestion.some(hasUnknownColour) ? [words, ...wroteBefore.slice(-4).reverse()].map((said) => extractFilters(productWordsOf(said)).color).find(Boolean) : undefined;
    const sizeKnown = (product: CatalogItem) => {
      const size = /\bsize\b/i.test(reason) ? undefined : sizeFor(product)?.label;
      return size && fit?.chest !== undefined && size === fit.chartSize ? `${size} (chest ${fit.chest} in)` : size;
    };
    const alert = textAction(
      deps.supportChatId,
      renderSupportAlert({
        chatId: message.chatId,
        phoneNumber: message.phoneNumber,
        displayName: message.displayName,
        customerName: agentResult?.customer.name ?? rejected?.customer.name ?? contact?.customerName ?? undefined,
        reason,
        pieces: (meant.length ? meant : inFront).slice(0, 5).map((product) => ({ product, size: sizeKnown(product), missing: missingSize(product) })),
        heading: heading ?? (inFront.length > 1 ? "They were just shown:" : undefined),
        colour: colourAsked,
        order: teamOrder ?? undefined,
        lastMessage: text,
      }),
    );
    // The alert and the reply go out even if a database step fails; the owner must hear about it.
    try {
      // Atomic pause + lead, then back to "requested": the bot keeps helping until the owner types.
      await repository.beginHandoff(conversation.id, reason, alert.actionId, interested);
      if (!(await ownerTookOver())) await repository.markHandoffPending(conversation.id);
    } catch (error) {
      console.error("Handoff bookkeeping failed; alert still sent", { conversationId: conversation.id, error });
      run.errorCode ??= "handoff_db_failed";
    }
    actions.push(alert);
    run.outcome = "handoff";
  }

  // They settled their size and the answer has no card or link: the piece's page with that size picked, so the order is
  // one tap away. Asked for the size of one of several pieces: each one's page, to pick it there.
  const unsized = asksSizeFirst && sizeWanted.length > 1 ? sizeWanted : [];
  const linkless = siteUrl && !order && !handoffRequested && !composed.cardActionIds.length && !composed.links.length;
  // "Mujhe ye chahiye", "available hai?" of one piece, no size said: its page, to pick it there.
  const [wantedPiece] = about.length === 1 && (wantsToOrder(words) || followUp === "this" || followUp === "sizes" || followUp === "fit") ? about : [];
  const replies = actions.flatMap((action) => (action.type === "text" ? [action.text] : []));
  if (linkless && (unsized.length || filters.size || (fit?.justAsked && fit.size))) {
    const justSent = (url: string) => lastReplyMessages(rows).some((sent) => sent.text?.includes(url));
    const asksWhichPiece = replies.some((said) => /\b(?:kau?n\w*|which|colou?rs?|rang)\b|کون|رنگ/iu.test(said));
    const inQuestion = sized.length ? sized.map(({ product: piece }) => piece.id) : activeProductId ? [activeProductId] : [];
    const about = composed.namedProductIds.length ? composed.namedProductIds : asksWhichPiece ? [] : inQuestion;
    // Several pieces were just shown: each one's page with that size, and they pick.
    const several = sized.length > 1 ? sized.map(({ product: piece }) => piece) : unsized;
    const each = several.map((piece) => ({ piece, url: productUrl(siteUrl, piece.sku, sizeFor(piece)?.value) }));
    if (each.length && !each.every(({ url }) => justSent(url))) {
      actions.push(textAction(message.chatId, [openYours(language), ...each.map(({ piece, url }) => `• *${productLabel(piece)}*: ${url}`)].join("\n")));
    }
    const product = !each.length && about.length === 1 ? products.get(about[0]!) : undefined;
    const size = product && isInStock(product) ? sizeFor(product) : undefined;
    if (product && size && !justSent(productUrl(siteUrl, product.sku, size.value))) actions.push(textAction(message.chatId, orderLine(product, language, siteUrl, size)));
  } else if (linkless && wantedPiece && isInStock(wantedPiece) && composed.namedProductIds.every((id) => id === wantedPiece.id)) {
    // Even right after its card, but not reply after reply, nor with "kaunsa colour?".
    const url = productUrl(siteUrl, wantedPiece.sku);
    const asksWhich = replies.some((said) => /\b(?:kau?n\w*|kon\w*|which)\b(?!\s+(?:s[aie]\s+)?size\b)|\b(?:colou?rs?|rang)\b|رنگ/iu.test(said));
    if (!asksWhich && !wordsOfLastReplies(rows, 2).some((said) => said.includes(url))) actions.push(textAction(message.chatId, orderLine(wantedPiece, language, siteUrl, sizeFor(wantedPiece))));
  }

  // After one or two new cards, a few related pieces (catalog/related.ts) and the way to the rest of the category;
  // after three, only the way. Never on a turn that hands the customer to the team, and never for cards sent before.
  // It is the first thing dropped when the turn has too many messages.
  let suggestionId: string | undefined;
  const newCards = composed.shownProductIds.filter((id) => !recentCards.has(id)).flatMap((id) => products.get(id) ?? []);
  const theirSize = newCards.length ? sizeFor(newCards[0]!)?.label : undefined;
  const lacksTheirSize = (product: CatalogItem) =>
    comesIn(product) === false || Boolean(theirSize && comesIn(product) === undefined && product.category === newCards[0]!.category && !hasUnknownSizes(product) && !hasSizeInStock(product, theirSize));
  const suggestion = handoffRequested || order
    ? similar
    : suggestionFor({
        language,
        cards: newCards,
        catalog: below === undefined ? catalog : catalog.filter((product) => product.pricePkr <= below),
        // Nothing the customer saw or the bot named in its last replies, nor what this reply names in its text, nor more
        // of the kind that is known not to come in their size.
        exclude: new Set([
          ...recentCards,
          ...recentlyNamedProductIds(rows, catalog),
          ...composed.namedProductIds,
          ...(newCards.length ? catalog.filter(lacksTheirSize).map((product) => product.id) : []),
        ]),
        styles,
        siteUrl,
        linked: new Set(composed.links),
      });
  if (suggestion) {
    // Right after the cards (or "sold out" for an order): the closing question ("koi pasand aya?") still comes last.
    const lastCard = order ? 0 : actions.findLastIndex((candidate) => composed.cardActionIds.includes(candidate.actionId));
    const list = order ? undefined : actions[lastCard];
    if (list?.type === "text" && !suggestion.productIds.length) {
      // Only the way to the rest of the kind: the last line of the list.
      list.text = `${list.text}\n\n${suggestion.text}`;
    } else {
      const action = textAction(message.chatId, suggestion.text);
      actions.splice(lastCard + 1, 0, action);
      suggestionId = action.actionId;
    }
    run.diagnostics = { ...run.diagnostics, suggested: suggestion.productIds.map(label) };
  }

  // Lead capture and memory. Never block the reply on these.
  await repository
    .saveCustomerDetails(message.chatId, {
      name: agentResult?.customer.name ?? rejected?.customer.name ?? undefined,
      location: agentResult?.customer.city ?? rejected?.customer.city ?? undefined,
      // Theirs, as far as they showed it; the first reply's until then. The page writes an order in English, whatever
      // the customer speaks.
      language: ownLanguage ?? (namesLanguage || (!chatLanguage && !order) ? language : undefined),
    })
    .catch(() => undefined);
  // The product now under discussion: the one the customer named by its code, else the first card sent, else the one they
  // replied to.
  const remembered = coded[0]?.id ?? composed.shownProductIds[0] ?? quoted[0]?.id;
  if (remembered && remembered !== conversation.activeProductId) await repository.rememberProduct(conversation.id, remembered).catch(() => undefined);
  run.candidateProductIds = composed.shownProductIds;

  if (deps.agent && shouldRefreshSummary(ingested.inboundTotal)) {
    const agent = deps.agent;
    const defer = deps.defer ?? ((task: () => Promise<void>) => void task().catch(() => undefined));
    defer(async () => {
      // Only what reached the customer; this turn's reply is still pending, so it goes into the next summary instead.
      const recent = deliveredMessages(await repository.loadRecentMessages(conversation.id, 30));
      const summary = await summarizeConversation({
        apiKey: agent.apiKey,
        baseUrl: agent.baseUrl,
        models: agent.summaryModels ?? agent.models,
        previousSummary: conversation.summary,
        lines: historyFromMessages(recent),
        fetchImpl: agent.fetchImpl,
      });
      if (summary) await repository.saveSummary(conversation.id, summary);
    });
  }

  return finish(capActions(actions, message.chatId, suggestionId));
}
