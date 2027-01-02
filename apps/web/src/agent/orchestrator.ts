import { randomUUID } from "node:crypto";
import type { BrainResponse, InboundMessage, Language, OutboundAction } from "@huzaifa/contracts";
import { embedImage, embedText, GeminiError } from "../ai/gemini";
import type { AgentRunRecord, BrainRepository, IngestResult } from "../catalog/repository";
import { productsByCode } from "../catalog/codes";
import { withFacts } from "../catalog/facts";
import { claimsAny, gapLine, gapNote, gapsAmongKinds, gapsOf, grants, onlyWishes, wishesIn, wishLabel, type Gap } from "../catalog/wishes";
import { hasPhotoWords, narrowPhotoHits, photoWords, type PhotoWords } from "../catalog/photo-words";
import { CATEGORY_FAMILIES, sameFamily, tokenize } from "../catalog/vocabulary";
import { bestPicks, cheaperInstead, goesWith, roleOf } from "../catalog/outfit";
import { LOOKS } from "../catalog/looks";
import { garmentsOf, isAudienceTerm, isGenericTerm, looksOf, namedAt, nameWords, productsIn, readWords, termScore } from "../catalog/words";
import { browseCatalog, coloursOf, extractFilters, garmentSaid, hasProductIntent, hasSizeInStock, hasUnknownColour, hasUnknownSizes, inStockSizes, isInStock, namedParts, namesKind, oneOf, productsNamedIn, searchCatalog, searchEach, separateAsks, type CatalogItem, type SearchFilters, type SearchHit, type SearchResult } from "../catalog/search";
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
import type { SentAs } from "../conversations/sent-as";
import { hidePrivate, isAccountsMessage } from "../orders/accounts";
import { OrderDesk, type DeskReply } from "../orders/desk";
import { DETAILS, trackingIn, withDetailsNamed, withoutPrivate, withoutTheirDetails } from "../orders/history";
import { lineFor, MAX_LINES, MAX_QUANTITY, type OrderLine } from "../orders/order";
import { isBankMessage, saysDone, saysPaid, seesPayment, showsPayment } from "../orders/paying";
import { asksIfDone, choosesCash, wishAfterwards } from "../orders/read";
import { isDeskReason } from "../orders/reasons";
import type { OrderStore } from "../orders/store";
import { asksDetails, cashTerms, detailsKept, withoutOpener } from "../orders/texts";
import { countsBySize, isSizeOf, quantityOf, sizesSaid, wantedIn, wroteSize, type Wanted } from "../orders/wanted";
import { holdsDetails } from "../orders/details";
import { asksBesides, complains, decidesToOrder, looseNumbersIn, plainlyOrders, quantityIn, wantsNewOrder, wantsOnTop, withoutCount } from "../orders/words";
import { missedWhileOpen } from "../pos/overview";
import { readOrders, withoutAskedItem, withoutPageText } from "../storefront/chat";
import { agesIn, ageSize, chartOf, choiceFor, fitsAge, sizePicker, type SizeChoice } from "../storefront/sizes";
import { DEFAULT_SHOP_SETTINGS, offersCash, shopStatus, type ShopSettings } from "../shop/settings";
import { AgentRejectedError, policyAmountsOf, runAgent, shopLinks, type AgentResult, type InboundImage } from "./agent";
import { asksAgain, asksForSomethingElse, asksToSeeAgain, composeReply, createProductRefs, formatPrice, orderLine, refFor, type ComposeResult, type DraftReply, type ProductRefs } from "./compose";
import { asksForAnything, asksHowToOrder, clearLanguage, detectLanguage, disclosure, fallbackDraft, lateApology, mixesLanguages, onlyGreets, openYours, pictureTooLine, PLACED_ALREADY, teamTopicLine, type SizeAskedBy } from "./fallback";
import { ASKS_CHEST_TOO, asksForUpper, asksSize, customerFit, fitLine, needsSize, parseSizeChart, readChest, readWaist, UNSURE, usesChart, withoutChest } from "./fit";
import { answerPieceTopics, asksAboutIt, asksForPhoto, asksWhatGoesWith, followUpIn, PIECE_TOPICS, pieceTopicsIn, POINTS_AT, saysOn } from "./follow-ups";
import {
  cardNameIndex,
  deliveredMessages,
  flattenUntrusted,
  formatHistory,
  historyFromMessages,
  lastReplies,
  lastReplyMessages,
  lastSuggestedProductIds,
  namedInLastWords,
  wordsOfLastReplies,
  productsInBotText,
  readCards,
  recentCardProductIds,
  recentlyNamedProductIds,
  shownProductIds,
  sinceTheirPicture,
  type StoredMessage,
} from "./memory";
import { AGENT_PROMPT_VERSION, buildTurnContext, deliveryCharge, describeFilters, productLine } from "./prompt";
import { catalogUrl, productUrl } from "./links";
import { ALL_RIGHT, askTheirSize, asksTheirSize, asksWhichOne, comesBackLater, mayOffer, offerIn, onlyThanks, onlyTakes, orderOffer, saysEnough, takenOf, takeYourTime, thanksToo, turnsDown, whichOffered, type Taken } from "./offers";
import { alongWith, asksIfItComes, asksOfRequest, hasAlready, piecesForTeam, requestInShort, stateOfRequest, teamsOrderIn, tellsState, waitsReason, wishPassedOn, wishReason, type WishOf } from "./order-request";
import { asksWhichOf, byPrice, namesakesOf, pickedEarlier, pricesDiffer } from "./picks";
import { ABOUT_PICTURE, askedInVideo, buysPicture, cardsInVideo, pickedInVideo, whichInVideo } from "./pictures";
import { ALL_OF_THEM, asksForNumber, inPlace, onlyNumbers, pricedAt, withoutLinks, withoutNumbers, withoutPlace } from "./places";
import { answerShopTopics, shopTopicsIn } from "./shop-topics";
import { chestLine, forTeam, orderInChat, orderReason, readSiteOrder, restForTeam, resumeOrder, saysMore, sentBefore, siteOrderReply, teamLines, withKnownSize, type SiteOrder } from "./site-order";
import { chartToPickFrom, chestInvite, measuresOf, sizeGuideText, sizeMeasures } from "./size-chart";
import { ASKS_SIZE_REASON, piecesLeft, soldOutAnswer, stockForOwner, stockLine, type Wish } from "./stock";
import { firstLook, suggestionFor, type Suggestion } from "./suggestions";
import { shouldRefreshSummary, summarizeConversation } from "./summary";
import { askedOf, colourless, inTheirWords, together, unwritten } from "../unanswered/record";
import { UNOPENED_REASON, unopenedLine, whereItIs } from "./unopened";
import { joined, pauseAfter, willAnswerLater, type Waiting, type WaitingStore } from "./waiting";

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

// Wanting to buy, caught without AI so a buyer still reaches the owner, or the order desk, while the AI is down.
const ORDER_INTENT =
  /\b(?:order|buy|purchase|checkout)\b|\b(?:le\s+lunga|le\s+lungi|le\s+lenge|le(?:na|ni)\s+(?:hai|he|hy|h)|khareed\w*|mangwa\w*|mangana)\b|\b(?:final|book|pack)\s*(?:kar|kr)\s*(?:do|de|dein|den|dain|dijiye|lo|lein|o|ein|en)\b|آرڈر|خرید|منگوا/iu;

export function wantsToOrder(text: string): boolean {
  return ORDER_INTENT.test(text) || decidesToOrder(text);
}

// The words of the order itself ("final kar dein", "le lunga"): no product is looked up by them. Whole phrases, as "le"
// alone is also in names ("Le Printemps Polo").
const ORDER_WORDS =
  /\bi(?:['’]?ll|\s+will|\s+want\s+to|\s+wanna|['’]d\s+like\s+to|\s+would\s+like\s+to)\s+(?:take|get|have|order|buy)\b|\b(?:order|buy|purchase|checkout)(?:\s+(?:kar|kr)?(?:na|ni|wana)\b)?(?:\s*(?:kar|kr)\s*(?:do|de|dein|den|dain|dijiye|lo|lein|o|ein|en|dun|doon)\b)?|\b(?:final|book|pack|confirm)\s*(?:kar|kr)(?:\s*(?:do|de|dein|den|dain|dijiye|lo|lein|o|ein|en|na|ni|dun|doon))?\b|\ble\s+(?:lunga|lungi|lenge|lein|lo|loon|lun)\b|\ble(?:na|ni)\s+(?:hai|he|hy|h)\b|آرڈر(?:\s*(?:کرنا|دینا|کر\s*دیں|کر\s*دو))?/giu;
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

// Said of an order there is already.
const THEIR_ORDER = [
  // "Mera order confirm hai na?", but not "mera size L hai, order".
  String.raw`(?:\b(?:mer[aei]|apn[aei]|h[au]mar[aei]|my|our)\s+(?!(?:size|chest|waist|age|budget|naa?m|name|number|address|liye)\b)|(?:میر|اپن|ہمار)[اےی]\s+)(?:\S+\s+){0,3}?${ORDER_WORD}`,
  // "Order bhej diya?", "order ka kya bana?".
  String.raw`${ORDER_WORD}[^.?!؟\n]{0,25}(?:\b(?:(?:ho|kar|kr|bh[ei]j|bhi?jwa|nikal)\s*(?:gay?a|gya|gay?i|gyi|gai|diy?a|di|liy?a|chuk\w*)|hua|huwa|kya\s+bana|placed|confirmed|cancell?ed)\b|(?:ہو|نکل|کر|بھیج|بھجوا)\s*(?:گیا|گئی|دیا|دی|لیا|چک\S*)|ہوا)`,
  // "Kal order kiya tha".
  String.raw`\border\s+(?:kiy?a|diy?a)\b|\bplaced\s+(?:\S+\s+)?order\b|آرڈر\s*(?:کیا|دیا)\s*(?:تھا|ہے)`,
].map((pattern) => new RegExp(pattern, "iu"));
// And of one they may still place: "order karun to kab tak milega?", "can I order it in L?", "aik aur order".
const MAY_ORDER =
  /\border\s+(?:kar|kr)(?:un?|oo?n|o|ein|en|ain|ne|t[aei]|ung[ai]|enge|ega)\b|\border\s+(?:kar|kr)\s+(?:rah\w*|sakt\w*|lun|loon|lein|len|lo)\b|\b(?:can|could|should|shall|if)\s+(?:i|we)\s+order\b|\bavail\w*\s+(?:for|to)\s+order\b|\b(?:naya|new|dusra|doosra|another|(?:ek|aik|one)\s+(?:aur|more))\s+order\b|آرڈر\s*کر(?:وں|یں|نے|تے|\s*سکت\S*|\s*رہ\S*)|(?:نیا|دوسرا|ایک\s*اور)\s*آرڈر/iu;

// Do they speak of an order they have placed? Then the word "order" is no wish for the piece. `known`: there is one, so
// "bhai order?" and "size change karna hai" are about that one too.
export function speaksOfPlacedOrder(text: string, known = false): boolean {
  if (MAY_ORDER.test(text)) return false;
  if (asksAboutOrder(text)) return true;
  if (WANTS_TO_ORDER.test(text)) return false;
  const named = new RegExp(ORDER_WORD, "iu").test(text);
  return (named && (known || complains(text) || THEIR_ORDER.some((pattern) => pattern.test(text)))) || ((named || known) && PLACED_ALREADY.test(text));
}

// With an order at hand, "kab tak ayega?" and "payment mil gayi?" are about that one.
const ASKS_ABOUT_THEIRS =
  /\b(?:kab|kitn\w*|when|kahan|kahaan|where)\b[^.?!؟\n]{0,30}\b(?:aa?y?e?g[aei]|aa?\s+ja\w*|aa?t[aei]|lag\w*|mil\w*|pohanch\w*|pohonch\w*|pahunch\w*|bhej\w*|nikl\w*|arriv\w*|come|get|receive|sent|send)\b|\bpayment\s+(?:mil|mili|rec\w*|confirm\w*|check|verify|verified|aa?|aai|aayi|pohanch\w*)\b|\b(?:got|received?|checked)\s+(?:my|the)\s+payment\b|کب\s[^.?!؟\n]{0,30}(?:آئے|ملے|پہنچ)|(?:پیمنٹ|ادائیگی)\s*(?:مل|پہنچ|کنفرم|چیک)/iu;

// More than this many messages from one chat within 60s skips automation (spam or a stuck client).
export const MAX_MESSAGES_PER_MINUTE = 8;
const HISTORY_LIMIT = 16;
// The whole turn must answer well inside the gateway's 45 s wait, cold starts and slow DB included.
const TURN_DEADLINE_MS = 38_000;
// An alert that failed or went unanswered this long is sent again when the customer asks again.
const REALERT_AFTER_MS = 3 * 60 * 60 * 1_000;
// One about an order request already when they ask where it stands, as long as the shop is open.
const REMIND_AFTER_MS = 30 * 60 * 1_000;
// A hello after that long opens a new talk.
const NEW_TALK_AFTER_MS = 12 * 60 * 60 * 1_000;
// Pictures sent one right after the other are one message to them.
const PICTURE_BURST_MS = 2 * 60 * 1_000;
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
  // Keeps what the AI can't answer now until it can. Without it the rules answer at once.
  waiting?: WaitingStore;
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
  // Orders made in the chat (orders/desk.ts): with it the bot takes one itself, up to the payment screenshot. Without
  // it every buyer goes to the team.
  orders?: OrderStore;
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
  // What it is about, with the size they take in it and what that measures by the size guide, or the size it is recorded
  // without. `inSize`: the same size, also where the reason says it all and `size` is left out.
  pieces: { product: CatalogItem; size?: string; fits?: string; missing?: string; inSize?: string }[];
  // Nobody recognised the piece in their picture: `pieces` are the closest ones they were shown for it.
  closest?: boolean;
  // In inches, when they said it, and the chart's size for it.
  chest?: number;
  chestSize?: string;
  // The colour they asked for, when it isn't recorded for a piece above.
  colour?: string;
  // Above several pieces: what they have to do with the customer.
  heading?: string;
  // An order from the website's button: every piece with its size.
  order?: SiteOrder;
  // Of an order in the chat, or of what comes after one: what the customer does now, and what the team had before.
  title?: string;
  before?: string;
  // Of the children they shop for, when there is more than one.
  ages?: readonly number[];
  // They sent one with this message; `fromVideo`: it is moments of their video.
  picture?: boolean;
  fromVideo?: boolean;
  // The message was said in a voice note.
  spoken?: boolean;
  // They sent one the bot couldn't open or make out.
  unopened?: SentAs;
  // How long the shop's till hasn't reported its stock, though the shop was open.
  tillQuietFor?: string;
  lastMessage: string;
}): string {
  const digits = input.phoneNumber ?? (input.chatId.endsWith("@c.us") ? input.chatId.slice(0, -5) : null);
  const lines = [
    input.title ?? (input.order ? "New order request from the website" : "A customer needs you"),
    `Name: ${input.customerName ?? input.displayName ?? "unknown"}`,
    digits ? `WhatsApp: +${digits} (https://wa.me/${digits})` : "WhatsApp: number hidden by WhatsApp (reply from the bot phone's chat list)",
  ];
  const ordered = input.order?.pieces ?? input.pieces;
  const another = input.chestSize && ordered.some(({ size }) => size && size !== input.chestSize) ? ` (size ${input.chestSize} by the chart)` : "";
  const chest = input.chest === undefined ? [] : [`Their chest: ${input.chest} in${another}`];
  const theirMessage = input.lastMessage ? [`${input.spoken ? "Said in a voice note" : "Message"}: "${input.lastMessage.slice(0, input.title ? 400 : 200)}"`] : [];
  if (input.order) {
    lines.push(...teamLines(input.order).map((line) => `Order: ${line}`));
    // Said earlier in the chat.
    if (!input.order.pieces.some((piece) => piece.chest !== undefined)) lines.push(...chest);
    if (input.colour) lines.push(`Colour asked for in this chat: ${input.colour} (colours not recorded, please check)`);
    lines.push(`In stock: ${ordered.map(({ product, size }) => `${ordered.length > 1 ? `${productLabel(product)} ` : ""}${stockForOwner(product, size ?? undefined)}`).join(", ")}`);
    if (input.order.words) lines.push(`Also wrote: "${input.order.words.slice(0, 200)}"`);
  } else {
    if (input.reason) lines.push(`Reason: ${input.reason.slice(0, 160)}`);
    // The price the customer pays: a sale lowers price_pkr itself (the higher "was" price is only for the website).
    const facts = ({ name, sku, pricePkr }: CatalogItem) => `${name} (${sku}), ${formatPrice(pricePkr)}`;
    const [piece, ...others] = input.closest ? [] : input.pieces;
    if (input.closest && input.pieces.length) lines.push(`Closest we showed them: ${input.pieces.map(({ product }) => facts(product)).join("; ")}`);
    if (others.length) {
      lines.push(input.heading ?? "Products:");
      lines.push(...input.pieces.map(({ product, inSize, missing }, index) => `${index + 1}. ${facts(product)}${inSize ? `, size ${inSize}` : ""}, ${piecesLeft(product, inSize)} in stock${hasUnknownSizes(product) ? " (sizes not recorded, please check the shelf)" : missing ? ` (size ${missing} is not in stock by our records)` : ""}`));
    } else if (piece) {
      lines.push(`Product: ${facts(piece.product)}`);
      if (piece.size) lines.push(`Size: ${piece.size}${piece.fits ? ` (${piece.fits})` : ""}`);
      lines.push(`In stock: ${stockForOwner(piece.product, piece.inSize)}`);
      if (piece.missing) lines.push(`Size ${piece.missing}: not in stock by our records, please check the shelf`);
      if (hasUnknownSizes(piece.product)) lines.push("Sizes: not recorded for this piece, please check the shelf");
    }
    if (others.length) lines.push(...new Set(input.pieces.flatMap(({ size, fits }) => (size && fits ? [`Size ${size}: ${fits}`] : []))));
    lines.push(...chest);
    if (input.colour) lines.push(`Colour asked for: ${input.colour} (not recorded, please check)`);
    if (input.before) lines.push(`Their request before this: ${input.before}`);
    lines.push(...theirMessage);
  }
  if (input.ages && input.ages.length > 1) lines.push(`They shop for children of ${input.ages.join(" and ")} years`);
  if (input.picture) lines.push(`Their ${input.fromVideo ? "video: in the chat on the bot's phone, or moments of it" : "picture: in the chat on the bot's phone, or"} in the admin under Conversations.`);
  if (input.unopened) lines.push(whereItIs(input.unopened));
  if (input.tillQuietFor && ordered.length && !input.closest) lines.push(`Candela hasn't reported for ${input.tillQuietFor}, so please check the stock too.`);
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
// Never what is in `keep`: where to pay and what was ordered.
const MAX_ACTIONS = 8;
export function capActions(actions: OutboundAction[], chatId: string, dropFirst?: string, keep: ReadonlySet<string> = new Set()): OutboundAction[] {
  const result = [...actions];
  const optional = dropFirst ? result.findIndex((action) => action.actionId === dropFirst && action.recipientChatId === chatId) : -1;
  if (result.length > MAX_ACTIONS && optional >= 0) result.splice(optional, 1);
  const lastDroppable = (type: OutboundAction["type"]) => result.findLastIndex((action) => action.recipientChatId === chatId && action.type === type && !keep.has(action.actionId));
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

// Why the team was called in, when it was only to answer something: an order that follows is news to it.
const ONLY_A_QUESTION = /^\s*(?:asks|sent a (?:picture|photo|video|voice note))\b/i;
// A handoff that is a sale, as the prompt words its reason ("Wants to order: <item>, size <X>").
const WANTS_TO_ORDER_REASON = /\bwants?\s+to\s+(?:order|buy|purchase|confirm)\b/i;
const PAYMENT_IN_PICTURE = /\bpayment\s+(?:screenshot|proof|receipt|slip)\b/i;
const ON_THE_WEBSITE = /^\s*ordered\b/i;
// The team has an order of theirs, or their payment.
const HAS_THEIR_ORDER = /\b(?:order\w*|buy|purchase|payment)\b/i;

// "Wants to order: … and asks for a discount": the order alone doesn't settle that.
const MORE_THAN_AN_ORDER = /\b(?:asks?|asked|complain\w*|discount|return|exchange|refund|bulk|wholesale|call|urgent\w*)\b/i;
// The chest they sent after an order, passed on to the team with that order's own reason in it.
const chestSent = (chest: number, order: string) => `Sent their exact chest, ${chest} in (${order})`;
const CHEST_SENT = /^Sent their exact chest, [\d.]+ in \(([^]*)\)$/;
// "42", "mera chest 42.5 inch hai ji": nothing but the measurement.
const ONLY_THEIR_CHEST = /^(?:[\p{P}\p{S}\s\p{Nd}]|\b(?:my|mera|meri|mere|exact|chest|seena|sina|chati|is|it|s|hai|he|h|ka|ki|size|in|inch|inches|cm|ji|jee|sir|bhai|aur|and)\b|میرا|میری|سینہ|انچ|ہے|جی)+$/iu;

// The stored product under discussion, unless it was only ever shown or named in replies that never reached the
// customer (`delivered` is `loaded` without those) and they didn't name it themselves (by its code or full name). Once
// they sent a picture, only what came up again after it (`sincePicture`) still is.
function underDiscussion(
  productId: string | null | undefined,
  loaded: readonly StoredMessage[],
  delivered: readonly StoredMessage[],
  sincePicture: readonly StoredMessage[] | undefined,
  catalog: readonly CatalogItem[],
): string | undefined {
  if (!productId) return undefined;
  const shownIn = (messages: readonly StoredMessage[]) => recentlyNamedProductIds(messages, catalog, Number.POSITIVE_INFINITY).has(productId);
  const namedIn = (messages: readonly StoredMessage[]) =>
    messages.some(
      (message) => message.direction === "inbound" && [...productsByCode(message.text ?? "", catalog), ...productsNamedIn(message.text ?? "", catalog)].some((product) => product.id === productId),
    );
  if (sincePicture && !shownIn(sincePicture) && !namedIn(sincePicture)) return undefined;
  const undelivered = loaded.filter((message) => !delivered.includes(message));
  return !shownIn(undelivered) || shownIn(delivered) || namedIn(delivered) ? productId : undefined;
}

// What the answer to a turn has to know of the messages that waited for the AI (waiting.ts).
type Waited = {
  // Those answered with this turn: their words are in its message already.
  turn: readonly Waiting[];
  // Stored messages that say nothing to this turn: the ones in it, and later ones that still wait.
  hidden: ReadonlySet<string>;
  // Keeps the turn until the AI can answer. Without it, or when it says false, the rules answer.
  hold?: (held: { errorCode: string; attempts: readonly string[]; latencyMs: number }) => Promise<boolean>;
};

const idsOf = (ids: readonly (string | null)[]) => new Set(ids.filter((id) => id !== null));
const triesOf = (turn: readonly Waiting[]) => Math.max(0, ...turn.map(({ tries }) => tries));

export async function processInboundMessage(message: InboundMessage, deps: OrchestratorDependencies): Promise<BrainResponse> {
  const { repository } = deps;
  if (isSupportChat(message, deps.supportChatId)) return { eventId: message.eventId, duplicate: false, actions: [] };

  const ingested = await repository.ingestInbound(message);
  // An older gateway doesn't ask again.
  const waiting = message.canWait && deps.agent ? deps.waiting : undefined;
  if (ingested.duplicate) {
    // Retried after a lost response: resend what this event produced but never got delivered.
    const replay = await repository
      .replayPendingActions(message.eventId, { customerChatId: message.chatId, supportChatId: deps.supportChatId, publicUrl: deps.publicUrl ?? (() => "") })
      .catch(() => []);
    // If the owner took over since, only the alert to them may still go out, never the bot's reply.
    const actions = ingested.conversation.state === "human_active" ? replay.filter((action) => action.recipientChatId !== message.chatId) : replay;
    const waits = !actions.length && (await waiting?.isWaiting(message.eventId).catch(() => false));
    return { eventId: message.eventId, duplicate: true, actions, ...(waits ? { waitMs: pauseAfter(1, []) } : {}) };
  }

  // Someone who sends too much at once gets no answer now, so what waits in the chat waits on.
  const tooFast = (ingested.recentInboundCount ?? 0) > MAX_MESSAGES_PER_MINUTE;
  const taken = (!tooFast && (await waiting?.takeWith(ingested.conversation.id, message).catch(() => undefined))) || { turn: [], later: [] };
  const { turn, later } = taken;
  const unseen = turn.length + later.length;
  return answerWith(turn, deps, () =>
    answer(
      joined([...turn.map((one) => one.message), message]),
      { ...ingested, firstContact: unseen ? ingested.totalMessages === unseen + 1 : ingested.firstContact },
      {
        turn,
        hidden: idsOf([...turn.map(({ messageId }) => messageId), ...later]),
        hold: waiting && (async (held) => waiting.keep({ ...held, conversationId: ingested.conversation.id, messageId: ingested.inboundMessageId, message, promptVersion: AGENT_PROMPT_VERSION })),
      },
      deps,
    ),
  );
}

// The answer to what has waited longest in a chat, now that the AI may work again. It may have to wait on.
export async function answerWaiting(chatId: string, deps: OrchestratorDependencies): Promise<BrainResponse> {
  const nothing: BrainResponse = { eventId: chatId, duplicate: false, actions: [] };
  const taken = deps.agent ? await deps.waiting?.takeNext(chatId) : null;
  if (!taken) return nothing;
  const { turn, later, ingested } = taken;
  return answerWith(turn, deps, () =>
    answer(joined(turn.map((one) => one.message)), ingested, { turn, hidden: idsOf([...turn.map(({ messageId }) => messageId), ...later]), hold: async () => true }, deps),
  );
}

// Whatever becomes of the turn, the messages in it that had waited are done, or they wait on.
async function answerWith(turn: readonly Waiting[], deps: OrchestratorDependencies, task: () => Promise<BrainResponse & { attempts?: readonly string[] }>): Promise<BrainResponse> {
  const { waiting } = deps;
  const settle = (step: Promise<void> | undefined) => step?.catch((error: unknown) => console.error("Waiting messages not settled", { error }));
  try {
    const { attempts, ...response } = await task();
    if (turn.length) await settle(response.waitMs ? waiting?.again(turn, attempts ?? []) : waiting?.done(turn, "bot"));
    return response;
  } catch (error) {
    if (turn.length) await settle(waiting?.giveBack(turn));
    throw error;
  }
}

async function answer(message: InboundMessage, ingested: IngestResult, waited: Waited, deps: OrchestratorDependencies): Promise<BrainResponse & { attempts?: readonly string[] }> {
  const startedAt = Date.now();
  const now = deps.now?.() ?? new Date();
  const { repository } = deps;
  const shop = deps.shop ?? DEFAULT_SHOP_SETTINGS;
  const publicUrl = deps.publicUrl ?? (() => "");
  const siteUrl = deps.siteUrl?.trim().replace(/\/+$/, "") || undefined;
  // Where the bot takes orders, the team hears of every payment, also in a chat that the bot leaves unanswered.
  const written = message.text?.trim() ?? "";
  const { unopened } = message;
  const mayPay =
    deps.orders !== undefined && ((message.type === "image" && !message.fromVideo) || unopened === "photo" || unopened === "document" || saysPaid(written) || showsPayment(written) || saysDone(written));
  // Paused: the owner is chatting with this customer.
  const paused = ingested.conversation.state === "human_active";
  if (paused && !mayPay) return { eventId: message.eventId, duplicate: false, actions: [] };

  const conversation = ingested.conversation;
  // Also while it waited for the AI.
  const turnStart = waited.turn.map(({ since }) => since).sort()[0] ?? new Date(startedAt - 2_000).toISOString();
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
    run.diagnostics = { ...run.diagnostics, actionIds: actions.map((action) => action.actionId), ...(waited.turn.length ? { waited: { messages: waited.turn.length, tries: triesOf(waited.turn) } } : {}) };
    // Diagnostics only; a failed insert must never block the customer's reply.
    await repository.recordAgentRun({ ...run, latencyMs: Date.now() - startedAt }).catch(() => undefined);
    return { eventId: message.eventId, duplicate: false, actions };
  };
  // The owner may start typing while this turn is being prepared; then the bot must step back.
  const ownerTookOver = () => repository.ownerRepliedSince(conversation.id, turnStart).catch(() => false);

  const tooFast = (ingested.recentInboundCount ?? 0) > MAX_MESSAGES_PER_MINUTE;
  if (tooFast && !mayPay) {
    run.outcome = "throttled";
    return finish([]);
  }

  const contact = ingested.contact;
  const loadingOrders = deps.orders?.load(conversation.id);
  const [recent, catalog, chatOrders, tillHeardAt] = await Promise.all([
    repository.loadRecentMessages(conversation.id, HISTORY_LIMIT),
    repository.loadCatalog().then((items) => withFacts(items, shop.productFacts)),
    loadingOrders?.catch(() => null),
    repository.stockHeardAt?.().catch(() => null),
  ]);
  const saved = recent.filter((row) => row.id === ingested.inboundMessageId || !waited.hidden.has(row.id));
  // The name and address they sent for a parcel say nothing about pieces and sizes.
  const parcels = [chatOrders?.open, ...(chatOrders?.earlier ?? [])].map((order) => order?.details);
  const loaded = deps.orders ? withoutTheirDetails(saved, parcels) : saved;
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
  const history = historyFromMessages(deps.orders ? withDetailsNamed(deliveredMessages(saved), parcels) : rows, ingested.inboundMessageId);
  // Where they live and what their number is, the model never reads.
  const detailsAsked = lastReplyMessages(rows).some((sent) => asksDetails(sent.text ?? ""));
  const unnamed = (said: string) => (deps.orders ? withoutPrivate(said, parcels, detailsAsked) : said);
  const status = shopStatus(shop, now);
  // The stock is the till's own, as of now: it has just reported, or was quiet only while the shop was closed.
  const tillQuiet = tillHeardAt ? missedWhileOpen(tillHeardAt, (at) => shopStatus(shop, at).open, now.getTime()) : undefined;
  const checkedNow = tillQuiet === false;
  const { sizeGuide } = shop.storefront;
  // An order from the website's button (site-order.ts): code answers it and tells the team. Its text was written by the
  // page, so only `theirs`, what the customer typed with it, is read for anything else.
  const site = readSiteOrder(written, catalog, sizeGuide);
  const theirs = site ? site.words : written;
  // A message that doesn't show its language (a name and address, "ok") is answered in the chat's language. What our
  // website wrote into it is English whoever sends it.
  const typed = withoutPageText(theirs);
  const recentCustomerText = rows
    .filter((row) => row.direction === "inbound" && row.id !== ingested.inboundMessageId)
    .slice(-3)
    .map((row) => withoutPageText(row.text ?? ""))
    .join(" ");
  const chatLanguage = contact?.preferredLanguage ?? clearLanguage(recentCustomerText);
  // Their bank writes English, whatever they speak.
  const shownLanguage = chatLanguage && isBankMessage(typed) ? undefined : clearLanguage(typed);
  // Urdu in a voice note is written down in Latin letters, also for someone who types in Urdu script.
  const ownLanguage = message.spoken && shownLanguage === "roman_ur" && chatLanguage === "ur" ? undefined : shownLanguage;
  // A voice note nobody could make out, before anything else: most who send one speak Urdu.
  const detectedLanguage: Language = ownLanguage ?? chatLanguage ?? detectLanguage(typed, message.unopened === "voice" ? "roman_ur" : "en");
  const namesLanguage = NAMES_LANGUAGE.test(typed);
  const mixed = !shownLanguage && mixesLanguages(typed);
  const handoffPending = conversation.state === "handoff_requested";
  const openRequest = handoffPending ? await repository.openHandoff(conversation.id).catch(() => null) : null;
  const hasPhoto = message.type === "image" && Boolean(message.media);
  const fromVideo = hasPhoto && message.fromVideo === true;

  // Re-delivered after an outage: say sorry for the wait, once — not when a reply already went out after they wrote
  // this (an earlier message of the same backlog got the apology).
  const sentAt = Date.parse(message.occurredAt);
  const waitedMs = now.getTime() - sentAt;
  const late = waitedMs > LATE_REPLY_AFTER_MS && !rows.some((row) => row.direction === "outbound" && row.source !== "system" && Date.parse(row.occurredAt) > sentAt);
  if (late) run.diagnostics = { ...run.diagnostics, lateMinutes: Math.round(waitedMs / 60_000) };
  // The pieces of the message they replied to: "ye L mein hai?" on a card is about that one.
  const quotes = site ? [] : (message.quoted ?? []).map(hidePrivate);
  let theirPicture: Promise<InboundImage | null> | undefined;
  const loadTheirPicture = () => (theirPicture ??= message.media && deps.loadImage ? deps.loadImage(message.media.objectPath).catch(() => null) : Promise.resolve(null));

  // The alert and the reply go out even if a database step fails; the owner must hear about it.
  const callTeamIn = async (reason: string, alertId: string, productIds: string[]) => {
    try {
      // Atomic pause + lead, then back to "requested": the bot keeps helping until the owner types.
      await repository.beginHandoff(conversation.id, reason, alertId, productIds);
      if (!paused && !(await ownerTookOver())) await repository.markHandoffPending(conversation.id);
    } catch (error) {
      console.error("Handoff bookkeeping failed; alert still sent", { conversationId: conversation.id, error });
      run.errorCode ??= "handoff_db_failed";
    }
  };
  const refreshSummary = () => {
    if (!deps.agent || !shouldRefreshSummary(ingested.inboundTotal)) return;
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
        lines: historyFromMessages(deps.orders ? withDetailsNamed(recent, parcels) : recent),
        fetchImpl: agent.fetchImpl,
      });
      if (summary) await repository.saveSummary(conversation.id, summary);
    });
  };

  // Where the bot takes orders itself, this message may be for the one that is open: a name and address, a change, "send
  // the account again", the payment screenshot. Null when the orders can't be read: buyers then go to the team.
  const inQuotes = quotes.flatMap((said) => productsInQuote(said, catalog));
  const lastAccounts = saved.findLast((row) => row.direction === "outbound" && isAccountsMessage(row.text ?? ""));
  const desk = deps.orders
    ? await OrderDesk.at(
        {
          store: deps.orders,
          conversationId: conversation.id,
          shop,
          siteUrl,
          status,
          now,
          language: detectedLanguage,
          catalog: products,
          checkedNow,
          customer: { chatId: message.chatId, phoneNumber: message.phoneNumber, displayName: contact?.customerName ?? message.displayName },
          replies: lastReplies(rows, 2).map((sent) => sent.map((row) => row.text ?? "")),
          shownLast: quotes.length ? inQuotes : [...recentlyNamedProductIds(rows, catalog, 1)],
          quoted: inQuotes,
          earlier: saved.flatMap((row) => (row.direction === "inbound" && row.id !== ingested.inboundMessageId && row.text ? [row.text] : [])).reverse(),
          chestAsked: rows.some((row) => row.direction === "outbound" && ASKS_CHEST_TOO.test(row.text ?? "")),
          accountsFailed: lastAccounts !== undefined && !rows.some(({ id }) => id === lastAccounts.id),
          ownerWrote: async (since) => saved.some((row) => row.source === "human" && Date.parse(row.occurredAt) > Date.parse(since)) || repository.ownerRepliedSince(conversation.id, since),
          model: deps.agent && { apiKey: deps.agent.apiKey, baseUrl: deps.agent.baseUrl, models: deps.agent.summaryModels ?? deps.agent.models, fetchImpl: deps.agent.fetchImpl },
          timeLeft: () => TURN_DEADLINE_MS - (Date.now() - startedAt) - 3_000,
        },
        loadingOrders,
      )
    : null;
  // `unsent`: the customer got none of the messages, as the owner has taken over the chat.
  const alertsOf = async (replies: readonly DeskReply[], unsent = false): Promise<OutboundAction[]> => {
    const alerts: OutboundAction[] = [];
    for (const [index, { alert, productIds }] of replies.entries()) {
      // Of two about the same matter, the later one tells all of it.
      if (!alert || replies.slice(index + 1).some((next) => next.alert?.quotes && next.alert.reason === alert.reason)) continue;
      const action = textAction(deps.supportChatId, unsent ? alert.unsent : alert.text);
      alerts.push(action);
      if (alert.handoff) await callTeamIn(alert.reason, action.actionId, productIds);
    }
    return alerts;
  };
  // What our website wrote (its "ask about this piece" button) is about that piece, never about the open order.
  const squeezed = (said: string) => said.replace(/\s+/g, " ").trim();
  const toDesk = [written, hasPhoto && !fromVideo ? loadTheirPicture : undefined, !hasPhoto && (unopened === "photo" || unopened === "document") ? unopened : undefined] as const;
  const unanswered = paused || tooFast;
  const heard = desk && !site && squeezed(typed) === squeezed(theirs) ? await (unanswered ? desk.hearPayment(...toDesk) : desk.hear(...toDesk)) : null;
  // With a sorry above for a late reply, and who answers below it for someone new.
  const dressed = (messages: readonly string[], as: Language): string[] =>
    messages.map((said, index) => [index === 0 && late && lateApology(as), said, index === messages.length - 1 && ingested.firstContact && disclosure(as)].filter(Boolean).join("\n\n"));
  // An order taken with this message.
  let took: DeskReply | null = null;
  // Its answer has the whole order in it: of what the open one made of the message before, only what still counts stays.
  const kept = ({ keep, ...reply }: DeskReply): DeskReply | null => (keep === true ? reply : keep?.length ? { ...reply, messages: keep, alert: undefined } : null);
  const fromDesk = (): DeskReply[] => [heard && took ? kept(heard) : heard, took].filter((reply) => reply !== null);
  const toldAtDesk = () => ({ name: took?.told?.name ?? heard?.told?.name, location: took?.told?.location ?? heard?.told?.location });
  // The order's own messages are the whole answer.
  const answerFromDesk = async (): Promise<BrainResponse> => {
    const replies = fromDesk();
    const takenOver = paused || (await ownerTookOver());
    // The team hears of an order or a payment, also when it is writing to them right now.
    const alerts = await alertsOf(replies, takenOver);
    const { outcome, productIds } = replies.at(-1)!;
    run.outcome = takenOver ? "owner_took_over" : outcome;
    if (takenOver) return finish(alerts);
    run.candidateProductIds = productIds;
    const texts = dressed(replies.flatMap(({ messages }) => messages), detectedLanguage);
    await repository.saveCustomerDetails(message.chatId, { ...toldAtDesk(), language: ownLanguage ?? (!chatLanguage && !site ? detectedLanguage : undefined) }).catch(() => undefined);
    const ordered = took?.productIds.at(-1);
    if (ordered && ordered !== conversation.activeProductId) await repository.rememberProduct(conversation.id, ordered).catch(() => undefined);
    refreshSummary();
    await desk!.sent();
    return finish(capActions([...texts.map((said) => textAction(message.chatId, said)), ...alerts], message.chatId));
  };
  if (unanswered) {
    if (heard) return answerFromDesk();
    run.outcome = "throttled";
    return paused ? { eventId: message.eventId, duplicate: false, actions: [] } : finish([]);
  }
  // A picture, a video or a voice note that came with it is still to be answered, unless it was the payment.
  if (heard && heard.rest === undefined && (heard.seen || (!hasPhoto && !unopened))) return answerFromDesk();
  // What is left of their message: neither what the open order took, nor a name and address sent before one.
  const words = heard ? (heard.rest ?? "") : desk && (site || !desk.open) ? await desk.setAside(theirs) : theirs;
  const sentDetails = desk !== null && !site && !heard && words !== theirs;
  const text = site ? written : words;
  const wantsHuman = wantsPerson(words);
  // The team was called in for more than an answer: they asked for a person, or it was handed an order.
  const teamsRequest = handoffPending && !ONLY_A_QUESTION.test(openRequest?.reason ?? "");
  // Then nobody asks them for a size and the team isn't called again. Where the bot takes the orders, it goes on taking them.
  const teamHasOrder = teamsRequest && !desk;
  const teamsOrder = teamsRequest ? (openRequest?.reason ?? "").replace(CHEST_SENT, "$1") : "";
  // The order the team has to confirm, with its sizes, where the bot takes none itself.
  const request = teamHasOrder ? teamsOrderIn(teamsOrder, catalog) : null;
  const requestOpen = request !== null && !request.cancelled;

  // Deterministic retrieval first: most turns need no tool call at all. A link in the message (the website's chat
  // button adds the product's page) holds no product words; the product codes are read from the whole text.
  // Their size for uppers, from what they wrote: a chest measurement is looked up in the shop's chart, and is no
  // product word or size number itself.
  const chart = parseSizeChart(sizeGuide);
  const isForKids = (product: CatalogItem) => traitsOf(product).age === "kids";
  const namesKids = (sent: string) => productsInBotText(sent, catalog).some((id) => products.has(id) && isForKids(products.get(id)!));
  const fit = chart ? customerFit(text, rows, chart, { currentId: ingested.inboundMessageId, summary: conversation.summary, wantsToOrder, forKids: namesKids }) : null;
  // "2", "no 3 ki price?" after a numbered list (the one they replied to, else the last reply's) names a piece of it,
  // unless the bot had asked for a number itself. Below a list of kids' pieces stands a question for the age: "2" is
  // still a piece then, "8" the age (fit.ts).
  const listed = (quotes.length ? quotes : lastReplyMessages(rows).map((sent) => sent.text ?? "")).map(readCards);
  const numbered = listed.some((list) => list.numbered) && !listed.some((list) => asksForNumber(list.words));
  const askedWhich = asksWhichOf(lastReplyMessages(rows));
  const cardNames = cardNameIndex(catalog);
  const plainWords = (said: string) => withoutLinks(said).replace(/\s+/g, " ").trim();
  // The piece of their video they want, after we asked which one ("doosri wali", "hoodie wali"): the one whose card went with
  // that question, or one that nobody has recognised yet. The team finds out which that is, and we show the closest we have.
  const inVideo = site || hasPhoto || unopened ? [] : askedInVideo(quotes.length ? quotes : lastReplyMessages(rows).map((sent) => sent.text ?? ""));
  const theirWords = plainWords(chart ? withoutChest(words) : words);
  const picks = pickedInVideo(withoutOrderWords(theirWords), inVideo);
  const videoCards = cardsInVideo(inVideo, picks.length ? [...recentCardProductIds(rows, cardNames, 1)].flatMap((id) => products.get(id) ?? []) : []);
  const pickedCards = picks.flatMap((called) => videoCards.get(called) ?? []);
  const unknownPicks = picks.filter((called) => !videoCards.has(called));
  // "32 waist 2 order kar dein": how many they want is no size of theirs. The 4 in "Jordan 4" belongs to a name.
  const count = quantityIn(words);
  const uncountedWords = count === undefined || catalog.some(({ name }) => tokenize(name).includes(String(count))) ? words : withoutCount(words);
  const wrote = unknownPicks.length ? unknownPicks.join(" aur ") : picks.length ? withoutPlace(words) : numbered ? withoutNumbers(words) : uncountedWords;
  const productText = chart ? withoutChest(wrote) : wrote;
  const searchText = plainWords(productText);
  const productWords = withoutOrderWords(searchText);
  const filters = extractFilters(productWords);
  // Its colour is only how we described it. Their own words add the size they take and what they want to spend.
  if (unknownPicks.length) {
    delete filters.color;
    const { size, maxPrice } = extractFilters(`${withoutPlace(theirWords)} ${unknownPicks.at(-1)!}`);
    if (size) filters.size = size;
    if (maxPrice) filters.maxPrice = maxPrice;
  }
  // The website's chat button wrote the item's name ("Export Jeans (L)"): that is no size of theirs.
  const ownWords = withoutAskedItem(productWords);
  if (filters.size && ownWords !== productWords) filters.size = extractFilters(ownWords).size;
  // "Hoodie L aur jeans 32": each piece asked for, with its own size.
  const asks = separateAsks(productWords);
  if (unknownPicks.length) for (const ask of asks) delete ask.filters.color;
  const byCode = site ? [] : productsByCode(text, catalog);
  const itemsOf = (ids: Iterable<string>) => [...new Set(ids)].flatMap((id) => products.get(id) ?? []);
  const quoted = itemsOf(quotes.flatMap((said) => productsInQuote(said, catalog))).slice(0, 3);
  // "Ye kitne ki hai?" with a picture, opened or not, means the piece in it, and so does "L mein hai?" after one: never a
  // piece shown before that, unless they replied to it. Sent with the size we had asked for, it changes no subject.
  const givesSize = Boolean(fit?.justAsked) && !POINTS_AT.test(words) && (Boolean(filters.size) || readChest(words, true) !== undefined);
  const ofPicture = (hasPhoto || unopened === "photo" || unopened === "video") && !givesSize && !quoted.length;
  const before = rows.filter((row) => row.id !== ingested.inboundMessageId);
  const inTalk = ofPicture ? [] : sinceTheirPicture(before);
  // The product under discussion is the first card of an earlier reply, or a piece the customer named by its code. A
  // card that never reached them puts nothing under discussion, unless they named that piece themselves.
  const activeProductId = quoted[0]?.id ?? underDiscussion(conversation.activeProductId, loaded, rows, ofPicture || inTalk.length < before.length ? inTalk : undefined, catalog);
  // What the last reply named without a card (its suggestions, a product in its text), for "doosra wala" next.
  const lastNamed = recentlyNamedProductIds(inTalk, catalog, 1);
  // The pieces some words name: of those in `among` the ones that fit ("nike wali"), else the few in the shop by that name
  // ("vilet wali", from the website or a list).
  const piecesNamed = (parts: readonly SearchFilters[], among: readonly CatalogItem[]): CatalogItem[] => {
    const hits = parts.flatMap((part) => {
      // Not their size: a piece whose sizes aren't recorded would never fit it.
      const what = { ...part, size: undefined };
      const here = searchCatalog(among, what, among.length).matches;
      // "Starz kid trouser" right after other trousers for kids: the one that has more of its words.
      const telling = Math.max(0, ...here.map((hit) => hit.tellingWords));
      const closer = searchCatalog(catalog, what, 5, { styleOf }).matches.filter((hit) => hit.tellingWords > telling);
      return closer.length > 0 && closer.length <= 3 ? closer : here;
    });
    return [...new Set(hits.map((hit) => hit.product))];
  };
  const lastSaid = rows.findLast((row) => row.direction === "inbound" && row.id !== ingested.inboundMessageId)?.text ?? "";
  const productWordsOf = (said: string) => withoutOrderWords(plainWords(withoutAskedItem(readOrders(chart ? withoutChest(said) : said).rest)));
  const namedBefore = namedParts(productWordsOf(lastSaid));
  // The pieces some words name in full, whatever was shown last. A name that says no more than the kind of piece ("Kids
  // Pants") names none.
  const namedInFull = (said: string): CatalogItem[] =>
    productsIn(said, catalog.filter(({ name }) => nameWords(name).length > 1))
      .filter(({ name }) => readWords(catalog, name).terms.some((term) => term.kind !== "category" && !isAudienceTerm(term) && !isGenericTerm(term)))
      .flatMap((product) => namesakesOf(product, catalog))
      .slice(0, 3);
  const theyNamed = namedInFull(productWordsOf(lastSaid));
  // What a size on its own is about: the piece they replied to, else the cards of the last reply, else the few pieces its
  // text named or linked, else what they had named themselves ("vilet wali final kar dein" - "kaunsa size?" - "L"), else
  // the cards of the reply before it, else the piece under discussion.
  const lastSent = itemsOf([...recentCardProductIds(inTalk, cardNames, 1)].reverse());
  const sentBeforeThat = itemsOf([...recentCardProductIds(inTalk, cardNames)].reverse());
  const picked = pickedEarlier(inTalk, ingested.inboundMessageId, cardNames, products);
  const pointsAtCard = lastSent.length > 1 && (inPlace(words, lastSent, numbered).length > 0 || pricedAt(words, lastSent).length > 0 || piecesNamed(namedParts(productWords), lastSent).length > 0);
  const showsMore = /\b(?:dikh\w*|show|options?)\b|دکھا/iu.test(searchText);
  // What we offered on top of the order the team has, and what of it they take: "pehla wala bhi", "blue jeans", "dono",
  // "6 saal bhi" (offers.ts). Pieces they were shown since are on offer as well: "doosra wala bhi kar dein".
  const addsToRequest = requestOpen && !site && !hasPhoto && !unopened && !wantsHuman;
  const teamHas = addsToRequest ? request.pieces.map(({ piece }) => piece) : [];
  const shownSince = (lastSent.length ? lastSent : itemsOf(lastNamed)).filter((product) => !teamHas.includes(product));
  const offered = addsToRequest ? offerIn(quotes.length ? [quotes.map((said) => ({ text: said }))] : lastReplies(before, 3), catalog, teamHas, isForKids) : null;
  const offer = offered ?? (addsToRequest && shownSince.length && shownSince.length <= 3 && !quoted.length ? { pieces: shownSince, asked: false } : null);
  // "L size hi bhejna" is about what they ordered, not about what the same reply offered on top.
  const namedLast = itemsOf(lastNamed);
  const orderedNamed = offered ? namedLast.filter((product) => teamHas.includes(product)) : [];
  const addsPlainly = addsToRequest && !showsMore && !asksBesides(words) && !asksIfItComes(words) && !asksForPhoto(words) && !shopTopicsIn(words).length;
  const fromOffer: Taken = offer && addsPlainly ? takenOf(offer, words, (among) => namedParts(productWords).map((part) => piecesNamed([part], among).filter((piece) => among.includes(piece)))) : { pieces: [] };
  // "Nimbus T-Shirt bhi": any other piece, by its name in full.
  const addedByName = addsPlainly && !fromOffer.pieces.length && !fromOffer.which && wantsOnTop(words) ? namedInFull(productWords) : [];
  const taken: Taken = addedByName.length === 1 && onlyTakes(words, addedByName) ? { pieces: addedByName } : fromOffer;
  const takesOffer = taken.pieces.length > 0;
  if (taken.age !== undefined) {
    filters.size = String(taken.age);
    delete filters.category;
    delete filters.text;
  }
  // "32" after "Plain Trouser ka kaunsa size chahiye?" is for that one, whatever else the reply named.
  const askedSizeOf = addsToRequest ? lastReplyMessages(rows).flatMap(({ text: sent }) => (sent && asksTheirSize(sent) ? itemsOf(productsInBotText(sent, catalog)) : [])) : [];
  const inView = firstWith(
    () => taken.pieces,
    () => quoted,
    () => askedSizeOf,
    // Before every card of the last reply, or those of an earlier one: the piece they had just named in full.
    () => (ofPicture || pointsAtCard ? [] : lastSent.length ? lastSent.filter((product) => theyNamed.includes(product)) : theyNamed),
    () => lastSent,
    () => (picked && (!lastNamed.size || lastNamed.has(picked.id)) ? [picked] : []),
    () => orderedNamed,
    () => (namedLast.length <= 3 ? namedLast : []),
    () => piecesNamed(namedBefore, sentBeforeThat),
    () => sentBeforeThat,
    () => itemsOf(activeProductId ? [activeProductId] : []),
  );
  // The ones this message is about: "doosri wali", "3000 wali", or those its words fit. "Ye hoodie L mein hai?" and "bdg
  // wali ki price?" describe a shown piece, they don't look for others; nor do words any name could have ("nice", "koi aur
  // design"), nor in a reply to a piece ones that no product has.
  const placed = picks.length ? pickedCards : firstWith(() => inPlace(words, inView, numbered), () => pricedAt(words, inView));
  let about = placed.length || picks.length ? placed : inView;
  if (!site && (filters.category || filters.color || filters.text)) {
    const pointed = takesOffer || quoted.length || placed.length || POINTS_AT.test(words) ? about : [];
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
  const elsewhere = asksForSomethingElse(searchText.replace(/^\s*(?:aur|and|اور)\s+/iu, "")) || showsMore;
  // "8 saal", "my son is 8" right after kids' pieces is the size for those, as "L" is after others. When none of them comes
  // in it, and before they saw any, it says who the kind of piece they look for is for.
  if (!site && !byCode.length && fit?.ageSaid && !filters.color && !filters.size && !filters.maxPrice && (filters.category ?? "kids") === "kids") {
    const { terms, unknown } = readWords(catalog, filters.text ?? "");
    const whoFor = terms.filter(isAudienceTerm);
    const onlyWho = terms.every((term) => isAudienceTerm(term) || isGenericTerm(term) || unknown.includes(term));
    const seen = new Set([...quoted, ...sentBeforeThat]);
    const theirs = onlyWho && !elsewhere ? about.filter((product) => seen.has(product) && isForKids(product) && whoFor.every((term) => termScore(product, term) > 0)) : [];
    if (fit.age !== undefined && theirs.some((product) => fitsAge(product, fit.age!) !== false)) {
      if (theirs.length < about.length) about = theirs;
      filters.size = ageSize(fit.age!);
      delete filters.category;
      delete filters.text;
    } else if (onlyWho) filters.category = "kids";
  }
  // "Iska collar hai?", "ye fleece hai?": what those pieces are like, and no search for others.
  const itsKind = !filters.category || about.every((product) => garmentsOf(product).has(filters.category!));
  const asksLook = !site && !byCode.length && !hasPhoto && about.length > 0 && about.length <= 3 && itsKind && !filters.color && !filters.size && !filters.maxPrice && asksAboutIt(words) && onlyWishes(filters.text ?? "") ? wishesIn(searchText) : [];
  if (asksLook.length) {
    delete filters.category;
    delete filters.text;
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
  const asksOutfit = !site && !byCode.length && !hasPhoto && about.length > 0 && asksWhatGoesWith(words);
  const followUp = site || byCode.length || hasPhoto ? undefined : asksChart ? "chart" : asksOutfit ? "outfit" : !about.length || namesOther ? undefined : filters.color ? "colours" : (followUpIn(words) ?? (placed.length && onlyNumbers(words) ? "this" : undefined));
  // With a photo or video that didn't open, "price?", "ye L mein hai?" and "iska fabric?" wait for whoever sees it: like one
  // sent alone, it leaves nothing to answer here.
  const asksOfIt =
    ofPicture && !hasPhoto && !site && !byCode.length && !namesOther && !asksChart && !wantsHuman && !wantsToOrder(words) && !asksAboutOrder(words) && !shopTopicsIn(words).length &&
    (followUpIn(words) !== undefined || Boolean(filters.size || filters.color) || pieceTopicsIn(words, true).length > 0);
  const onlyUnopened = Boolean(unopened) && (asksOfIt || (!text && !hasPhoto));
  if (followUp === "colours" && filters.color && about.every((product) => product.category === about[0]!.category)) filters.category = about[0]!.category;
  const sizeIn = (product: CatalogItem, size: string | undefined): SizeChoice | undefined => {
    const picker = size ? sizePicker(product, sizeGuide) : null;
    return picker ? choiceFor(picker, size!) : undefined;
  };
  // "32" or "34 waist hai meri" right after jeans or trousers.
  if (!site && !byCode.length && !filters.size && !filters.category && !filters.color) {
    const waist = readWaist(productWords);
    // One that none of them comes in ("33") is answered with those there are.
    const inNumberSizes = (product: CatalogItem) => inStockSizes(product).some((size) => /^\d{2}$/.test(size));
    if (waist && about.length && (about.some((product) => sizeIn(product, waist)) || about.every(inNumberSizes))) {
      filters.size = waist;
      delete filters.text;
    }
  }
  const saysSize = Boolean(filters.size) || (fit !== null && readChest(words, fit.justAsked) !== undefined);
  const wroteBefore = rows.filter((row) => row.direction === "inbound" && row.id !== ingested.inboundMessageId).map((row) => row.text ?? "");
  // "42" or "M kar dein", when the bot asked the size of their order from the website: the order goes on.
  const resumes = !site && !hasPhoto && !ofPicture && !wantsHuman && !byCode.length && !filters.category && !filters.color;
  const order = site
    ? withKnownSize({ ...site, words }, fit, sizeGuide)
    : resumes
      ? resumeOrder({
          text,
          earlier: wroteBefore.slice(-5).reverse(),
          lastReply: lastReplyMessages(rows).map((sent) => readCards(sent.text ?? "").words),
          sizes: [filters.size, fit?.size],
          chest: fit?.chest,
          offChart: Boolean(fit && fit.chest !== undefined && !fit.size),
          catalog,
          guide: sizeGuide,
        })
      : null;
  const coded = order ? order.pieces.map((piece) => piece.product) : byCode;
  // They ordered before, and now send the exact chest we recommended: the team gets it for that order.
  const goesByChest = (product: CatalogItem) => sizePicker(product, sizeGuide)?.measure === "chest";
  const codedInOrder = teamsOrder ? productsByCode(teamsOrder, catalog) : [];
  const piecesOrdered = (codedInOrder.length || !teamsOrder ? codedInOrder : productsIn(teamsOrder, products.values())).slice(0, 3);
  const chestForOrder = !order && !wantsHuman && Boolean(fit?.chestSaid) && (WANTS_TO_ORDER_REASON.test(teamsOrder) || ON_THE_WEBSITE.test(teamsOrder) || requestOpen) && (!piecesOrdered.length || piecesOrdered.some(goesByChest));
  // Once known, their size filters every upper they ask about; a chest they just gave counts as naming the size.
  if (fit?.size && !filters.size && (asksForUpper(searchText) || (fit.size === fit.chartSize && (productText !== wrote || fit.justAsked)))) filters.size = fit.size;
  if (fit && (fit.size || fit.chest !== undefined)) run.diagnostics = { ...run.diagnostics, fit: { size: fit.size, chest: fit.chest } };
  // Kids' pieces go by the child's age: a size named by it ("size 12"), else the one they said.
  const namedAge = Number(filters.size?.match(/^(\d{1,2})Y?$/)?.[1] ?? 99);
  const childsAge = namedAge <= 18 ? namedAge : fit?.age;
  const ageFor = (product: CatalogItem): number | undefined => (isForKids(product) ? childsAge : undefined);
  // Of several children, it has to fit one.
  const childrensAges = childsAge !== undefined ? [childsAge] : (fit?.ages ?? []);
  const comesInOneOf = (product: CatalogItem, ages: readonly number[]): boolean | null | undefined => {
    if (!isForKids(product) || !ages.length) return undefined;
    const fits = ages.map((age) => fitsAge(product, age));
    return fits.includes(true) || (fits.every((known) => known === false) ? false : null);
  };
  const comesIn = (product: CatalogItem) => comesInOneOf(product, childrensAges);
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
    const pieces = picks.length
      ? pickedCards
      : wantsAll
        ? inView
        : firstWith(
            () => inPlace(words, inView, numbered),
            () => pricedAt(words, inView),
            () => (askedWhich || wantsToOrder(words) ? byPrice(words, inView) : []),
            () => piecesNamed(naming, inView),
            () => onlyOne(inView.filter((product) => lastWords.has(product.id))),
            () => onlyOne(piecesNamed(namedBefore, inView)),
            () => inView,
          );
    return { pieces, heading: pieces.every((product) => inView.includes(product)) ? "They were just shown:" : "They may mean:" };
  };
  // Which piece of a name that several have an order is for. All of them, as long as nothing they said or saw tells; two at
  // one price look the same to them, so those stay together.
  const whichOf = (named: CatalogItem): CatalogItem[] => {
    const same = namesakesOf(named, catalog);
    if (same.length < 2) return [named];
    const oneIn = (pieces: readonly CatalogItem[]) => {
      const among = same.filter((piece) => pieces.includes(piece));
      return pricesDiffer(among) ? [] : among;
    };
    const exact = firstWith(() => same.filter((piece) => coded.includes(piece)), () => same.filter((piece) => quoted.includes(piece)));
    if (exact.length) return exact;
    const [one] = firstWith(() => oneIn(byPrice(words, same)), () => oneIn(piecesMeant().pieces), () => oneIn(itemsOf(shownProductIds(loaded, cardNames))));
    return one ? same.filter((piece) => piece.pricePkr === one.pricePkr) : same;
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
  const alike = followUp === "more" || followUp === "cheaper" || oneColour ? moreLike() : null;
  // "Is ke saath kya pehnun?": what is worn with it, of the kind they name. Nothing like it for less: another kind that
  // does the same job.
  const saysKind = (said: string) => {
    const what = extractFilters(productWordsOf(said));
    return Boolean(what.category || what.color || (what.text && !asksForAnything(said)));
  };
  const lastWish = wroteBefore.findLast((said) => saysKind(said) || (asksForAnything(said) && followUpIn(said) !== "more"));
  const salesPicks =
    followUp === "more" && lastWish !== undefined && !saysKind(lastWish)
      ? // "Aur dikhao" after a first look at the shop: the next ones of its window.
        bestPicks(catalog, { exclude: new Set(shownProductIds(loaded, cardNames)), styleOf, comesIn, leansTo, now })
      : followUp === "outfit"
      ? goesWith(about[0]!, catalog, { limit: 3, exclude: new Set(shownProductIds(loaded, cardNames)), styleOf, comesIn, now, kind: filters.category ? (product) => garmentsOf(product).has(filters.category!) : undefined })
      : followUp === "cheaper" && !alike!.matches.length
        ? cheaperInstead(about.reduce((least, product) => (product.pricePkr < least.pricePkr ? product : least)), catalog, { exclude: new Set(shownProductIds(loaded, cardNames)), styleOf, comesIn, now })
        : [];
  const more: SearchResult | null = salesPicks.length
    ? { matches: salesPicks.map((product) => ({ product, score: 0, category: null, color: null, sizeInStock: null, withinBudget: null, wordOverlap: 0, tellingWords: 0 })), alternatives: [], filters, unmatchedWords: [] }
    : alike;
  // The team still has to say which piece their last picture shows, and no other came up since.
  const awaitsPiece = !ofPicture && !order && !namesOther && !coded.length && !inView.length && inTalk.length < before.length && ABOUT_PICTURE.test(openRequest?.reason ?? "");
  const pieceInPicture = unknownPicks.length ? `the ${unknownPicks.join(" and the ")} in their video` : "the piece in the picture they sent";
  // A colour or size alone says something about that piece: it looks for no others.
  const found = more ?? (colourways?.matches.length ? colourways : null) ?? (sized.length || awaitsPiece || (ofPicture && !namesOther) || !hasProductIntent(filters) ? null : asks.length ? searchEach(catalog, asks, 4, searching) : searchCatalog(catalog, filters, 5, searching));
  // None of the kind comes in the child's age: what else there is for them in it.
  const noneForAge = childrensAges.length > 0 && found !== null && !found.kinds && found.matches.length > 0 && found.matches.every(({ product }) => comesIn(product) === false);
  const forThem = (product: CatalogItem) => isInStock(product) && comesIn(product) !== false && whoFor.every((term) => termScore(product, term) > 0);
  const search = noneForAge ? { ...found, matches: [], alternatives: searchCatalog(catalog.filter(forThem), { category: "kids" }, 3, searching).matches } : found;
  // "Ladies shirt hai?": who they want it for, when the catalog tells.
  const said = search && !search.kinds && !coded.length ? readWords(catalog, searchText) : null;
  const [wearer, ...otherWearers] = said ? said.terms.filter((term) => isAudienceTerm(term) && !said.unknown.includes(term)) : [];
  const audience = wearer && !otherWearers.length ? { who: wearer.value === "women" ? "ladies" : wearer.value, fits: (product: CatalogItem) => termScore(product, wearer) > 0 } : undefined;
  // What they want it to be besides its kind, colour and size: "fleece", "collar wali", "Nike".
  const pieceWishes = search && !more && !coded.length ? wishesIn(searchText) : [];
  const gapsIn = (pieces: readonly CatalogItem[]) => (search?.kinds ? gapsAmongKinds : gapsOf)(pieces, pieceWishes);
  // Another colour of the very design they were shown comes before other designs.
  if (followUp === "colours" && search) search.matches.sort((a, b) => Number(designs.has(styleOf(b.product))) - Number(designs.has(styleOf(a.product))));
  // No piece is recorded in the colour they want, and some have no colour recorded at all.
  const colourToCheck = filters.color && !search?.matches.some((hit) => hit.color === "exact") && (search?.matches.some((hit) => hit.color === "unknown") || about.some(hasUnknownColour)) ? oneOf(coloursOf(filters)) : undefined;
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
    !ofPicture && (recentCards.size > 0 || missedCards.size > 0) && !coded.length && !filters.category && !filters.color && !filters.size && !(filters.text && search?.matches.length) && asksToSeeAgain(searchText);
  // Right after a suggestion list, "inki pics bhejo" asks for the pieces it named, which got no card yet; "inko dobara
  // bhejo" (again) still means the cards above it.
  const listedLast = lastSuggestedProductIds(rows, catalog).filter((id) => products.has(id)).slice(0, 3);
  // "Dono dikhao", "pehla wala dikhao": those of that list.
  const toSee = showsMore && !ofPicture && !coded.length && !namesOther && !filters.size ? (ALL_OF_THEM.test(words) ? listedLast : inPlace(words, listedLast)) : [];
  const suggestedNow = asksSame && !asksAgain(searchText) ? listedLast : toSee;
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
  // What they ask of a piece's look: its own words when they're recorded, else the team looks. Its fabric is a topic above.
  const looksAsked = order ? [] : asksLook.filter((wish) => wish.kind === "look");
  const unseen: Gap[] = looksAsked.filter((wish) => about.some((product) => grants(product, wish) === undefined)).map((wish) => ({ wish, state: "unsure" }));
  const lookOf = (product: CatalogItem) => `${productLabel(product)}: ${product.facts?.join(", ") || [...looksOf(product).has].map((look) => LOOKS[look].short).join(", ")}`;
  if (looksAsked.length > unseen.length) pieceAnswer.known.push(...about.map(lookOf).filter((line) => !pieceAnswer.known.includes(line)));
  const forTeamOnly = [...(photoWanted.length ? ["a photo"] : []), ...unseen.map(({ wish }) => `its ${wishLabel(wish, "en")}`), ...pieceAnswer.unknown.map((topic) => PIECE_TOPICS[topic]), ...(asksItsColour ? [filters.color ? `whether it comes in ${filters.color}` : "its colours"] : [])];
  if (followUp) run.diagnostics = { ...run.diagnostics, followUp };
  // Who wants to be shown something and hasn't said what gets the shop window: one of a kind, in season, those with a
  // photo first, for whom they shop for.
  const shopWindow = bestPicks(catalog, { styleOf, comesIn, leansTo, now, limit: 4, exclude: recentCards });
  const overview = { ...browseCatalog(catalog, undefined, 4, { styleOf }), ...(shopWindow.length ? { top: shopWindow } : {}) };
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
  const semanticQuery = embeddings && !coded.length && unnamed(searchText) === searchText ? semanticQueryFor(searchText, filters, search) : null;
  const semanticStarted = Date.now();
  // The customer's photo: for the model to look at, and for photo search (which also works without the model).
  // A catalog without photos has nothing to match: no embedding call until the shop adds some.
  // Nor while the photo-search migration is known to be missing (the repository rechecks every 10 minutes).
  const photoSearch = hasPhoto && catalog.some((product) => product.imagePaths.length > 0) && (repository.photoSearchReady?.() ?? true) ? deps.photoSearch : undefined;
  const imageLoad = hasPhoto && (deps.agent || photoSearch) ? loadTheirPicture() : Promise.resolve(null);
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
  // "Starz kid trouser": its card goes out, whatever else the model makes of it.
  const namedNow = order || coded.length || hasPhoto || ofPicture || asksSame || wantsToOrder(words) || topics.length ? [] : namedInFull(searchText).filter((product) => isInStock(product) && !recentCards.has(product.id));
  for (const product of namedNow) refFor(refs, product);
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
  const seeAgain = (asksSame || toSee.length > 0) && !photoWanted.length;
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
  const recognised = itemsOf(photoMatch ? [photoMatch.id] : []);
  // Several pictures sent at once come as one message each. Once one of them has its answer, the others get one of their own
  // only when it shows a piece: never the same words four times.
  const wordless = (row: StoredMessage) => row.direction === "inbound" && row.contentType === "image" && !row.text?.trim();
  const previous = before.findLast((row) => row.direction === "inbound");
  const sinceWords = before.slice(before.findLastIndex((row) => row.direction === "inbound" && !wordless(row)) + 1);
  const inBurst =
    hasPhoto && !fromVideo && !text && !quotes.length && !desk?.open && previous !== undefined && wordless(previous) && sentAt - Date.parse(previous.occurredAt) < PICTURE_BURST_MS &&
    sinceWords.slice(sinceWords.findIndex(wordless)).some((row) => row.direction === "outbound");
  const saysNothing = () => {
    run.outcome = "picture_burst";
    return finish([]);
  };
  if (inBurst && !deps.agent && !recognised.length && ABOUT_PICTURE.test(openRequest?.reason ?? "")) return saysNothing();
  // What the customer asked for themselves: a piece by its code or full name, a confident match for their photo, or the
  // piece under discussion (unless they now look for a kind or colour). Only these may get a card while sold out, which
  // the reply then says; any other sold-out piece is never offered, not even as an alternative (compose.ts).
  const askedFor = new Set(
    [
      ...codedIds,
      ...productsNamedIn(searchText, catalog).map((product) => product.id),
      ...recognised.map((product) => product.id),
      ...(activeProductId && !filters.category && !filters.color ? [activeProductId] : []),
    ].filter((id) => products.has(id)),
  );

  // The uppers an order is about that still need the customer's size. A customer asking for a person, a bulk order and
  // a customer the team already has are never held up.
  const orderedIn = (reason: string): CatalogItem[] => {
    const named = [...new Set(productsInReason(reason, refs).flatMap(whichOf))];
    return firstWith(() => named, () => coded, () => recognised, () => piecesMeant().pieces);
  };
  // Pieces of one name at different prices that an order leaves open. Asked once for this order, the team gets them all.
  const toChooseFrom = (reason: string): CatalogItem[] =>
    order || wantsHuman || teamHasOrder || (askedWhich && wantsToOrder(lastSaid)) ? [] : (productsIn(reason, refs.byRef.values()).map(whichOf).find(pricesDiffer) ?? []);
  const withPrices = (pieces: readonly CatalogItem[]) => pieces.map((product) => `${refFor(refs, product)} (${formatPrice(product.pricePkr)})`).join(", ");
  const waitingForSize = (reason: string): CatalogItem[] => {
    if (!fit || wantsHuman || teamHasOrder || /\b(?:bulk|wholesale)\b/i.test(reason)) return [];
    // An order taken here has the size of every piece that comes in some: the waist of jeans and a child's age as well.
    const lacksSize = (product: CatalogItem) =>
      desk !== null && !fit.settled && isInStock(product) && sizePicker(product, sizeGuide) !== null && !sizeFor(product) && !missingSize(product) && !(usesChart(product) && fit.chest !== undefined);
    return orderedIn(reason).filter((product) => needsSize(product, fit) || lacksSize(product)).slice(0, 3);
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

  // An answer to the size asked before their order could go on: the order goes on. The desk also remembers it over other
  // questions in between, as long as each of our replies asked for the size again.
  const timesAsked = desk && !desk.open ? lastReplies(rows, 3).findIndex((sent) => !asksSize(sent.map((row) => row.text ?? ""))) : 1;
  // Their name and address were for a piece, too.
  const sentAddress = desk !== null && holdsDetails(saved.findLast((row) => row.direction === "inbound" && row.id !== ingested.inboundMessageId)?.text ?? "");
  const wantedIt = [...wroteBefore]
    .reverse()
    .slice(0, timesAsked < 0 ? 3 : Math.max(1, timesAsked))
    .some((said, index) => (index === 0 || saysSize) && (wantsToOrder(said) || (index === 0 && sentAddress)) && !asksAboutOrder(said));
  const sizeOpen = Boolean(fit?.justAsked && !ofPicture && wantedIt && !filters.category && !filters.color && !coded.length);
  // "Delivery kab tak hogi?" first: the desk's order waits, and the size is asked again below the answer.
  const sizeWaits = desk !== null && sizeOpen && !saysSize && !UNSURE.test(words) && followUp !== "no" && (asksBesides(words) || topics.length > 0 || shopTopicsIn(words).length > 0);
  const answersSize = sizeOpen && !sizeWaits && followUp !== "no";

  // "Order kaise karna hai?": on the website, once its address is known, or right here where the bot takes orders.
  const asksHow = (Boolean(siteUrl) || desk !== null) && asksHowToOrder(text, desk !== null);
  // A status question is never taken for wanting to order, nor is "bulk order ka rate?".
  // Where the bot takes the order, "order kitne din mein aata hai?" only asks.
  const onlyAsks = desk !== null && asksBesides(text) && !decidesToOrder(text);
  // A name and address, while one piece is talked about: the parcel is for that one.
  const givesParcel = sentDetails && desk.toldParcel && !wantsHuman && (coded.length === 1 || (about.length === 1 && !namesOther));
  const orders = !order && !asksAboutOrder(text) && !asksHow && !pieceAnswer.unknown.includes("bulk") && ((wantsToOrder(text) && !onlyAsks) || answersSize || givesParcel);
  const lacking = wantsHuman ? undefined : orders ? lackingOf(orderedIn(text)) : onlySize ? lackingOf(about) : undefined;
  // They want one piece and said their size for it before ("511 mein 32 hai?"): nothing is left to ask.
  const [toOrder, ...alsoToOrder] = orders && !lacking && !wantsHuman && !teamHasOrder && !isVague() ? orderedIn(text) : [];
  const sizeToOrder = toOrder && !alsoToOrder.length ? sizeFor(toOrder) : undefined;

  // ---- An order that is taken here (orders/desk.ts).

  // The colour they asked for, when it isn't recorded for one of these pieces: "Black hoodie hai?", then an order.
  // What they said of another piece ("black jeans hai?") is no wish for this one.
  const colourWanted = (pieces: readonly CatalogItem[]): string | undefined => {
    if (!pieces.some(hasUnknownColour)) return undefined;
    const kinds = pieces.flatMap((piece) => [...garmentsOf(piece), ...(isForKids(piece) ? ["kids"] : [])]);
    const meant = ({ category }: SearchFilters) => !category || kinds.some((kind) => kind === category || sameFamily(CATEGORY_FAMILIES, kind, category));
    const colourIn = (said: string): string | undefined => {
      const named = productsIn(said, refs.byRef.values());
      if (named.length && !named.some((piece) => pieces.includes(piece))) return undefined;
      const parts = namedParts(productWordsOf(said));
      return parts.length ? parts.find((part) => part.color && meant(part))?.color : extractFilters(productWordsOf(said)).color;
    };
    return firstWith(...[words, ...wroteBefore.slice(-4).reverse()].map((said) => () => [colourIn(said)].filter((colour) => colour !== undefined)))[0];
  };
  const goesByWaist = (product: CatalogItem): boolean => sizePicker(product, sizeGuide)?.measure === "waist";
  // Jeans, and shoes.
  const inNumbers = (product: CatalogItem): boolean => goesByWaist(product) || sizePicker(product, sizeGuide)?.kind === "waist";
  // How the size of these is asked for, when that isn't by the chest.
  const sizeAskedBy = ([piece, ...more]: readonly CatalogItem[]): SizeAskedBy =>
    !piece || more.length || usesChart(piece) ? "chest" : isForKids(piece) ? "age" : goesByWaist(piece) ? "waist" : "size";
  // The pieces whose order waits for the size.
  const waitingFor = sizeWaits ? piecesMeant().pieces : [];
  // They made up their mind: "order kar dein", or "L" when we asked for the size of their order.
  const decides = decidesToOrder(words) || (answersSize && saysSize) || givesParcel;
  // The sizes they want a piece in; [null] for one that comes in no sizes, none when they never said. One the model names
  // counts only when the customer wrote it.
  const sizesToTake = (product: CatalogItem, named: readonly string[]): (string | null)[] => {
    if (!sizePicker(product, sizeGuide)) return [null];
    if (named.length && named.every((size) => wroteSize(size, [words, ...wroteBefore]))) return [...named];
    const known = sizeFor(product)?.label ?? (hasUnknownSizes(product) ? filters.size : undefined);
    return known && named.length < 2 ? [known] : [];
  };
  // Their words for this order. After a numbered list "2 order kar dein" picks from it, unless it names its piece.
  const counting = [words, ...(answersSize ? [lastSaid] : [])].map((said, before) => {
    const lists = before ? lastReplyMessages(rows.slice(0, rows.findLastIndex((row) => row.direction === "inbound" && row.id !== ingested.inboundMessageId))).map((sent) => readCards(sent.text ?? "")) : listed;
    return { said, alone: !lists.some((list) => list.numbered) || productsIn(said, refs.byRef.values()).length > 0 };
  });
  const countOf = (piece: CatalogItem, alone = true): number | undefined => counting.map((from) => quantityOf(from.said, piece, alone && from.alone)).find((number) => number !== undefined);
  // One piece, although there is a number in it that nobody could place: they hear of it.
  const uncounted = ([line, ...more]: readonly OrderLine[]): boolean => {
    const piece = line && products.get(line.productId);
    return !!piece && !more.length && line.quantity === 1 && countOf(piece) === undefined && counting.some(({ said, alone }) => alone && looseNumbersIn(said).some((number) => !isSizeOf(piece, number)));
  };
  // Of the pieces with one name and price, the one in view, else the first that can be had. The number they want stays in
  // the line: the desk tells them when there are fewer.
  const linesFor = ({ piece, sizes, quantity = 1 }: Wanted<CatalogItem>): OrderLine[] => {
    const same = whichOf(piece);
    const candidates = [...same.filter((other) => inView.includes(other)), ...same];
    const wanted = sizesToTake(candidates[0]!, sizes);
    // "L aur M, 2 piece": one of each. "L aur M, 5 piece" only they can tell.
    const each = wanted.length < 2 ? quantity : quantity === 1 || quantity === wanted.length ? 1 : Number.POSITIVE_INFINITY;
    const lines = each > MAX_QUANTITY ? [] : wanted.flatMap((size) => candidates.map((one) => lineFor(one, size, each, sizeGuide)).find((line) => line !== null) ?? []);
    return lines.length === wanted.length ? lines.map((line) => ({ ...line, quantity: each })) : [];
  };
  const piecesIn = (said: string) => productsIn(said, refs.byRef.values());
  // The pieces an order in these words, or in the model's for it, is surely for.
  // "Jeans 32, shirt L", after we asked for the size of both.
  const askedSize = lastReplyMessages(rows).some((sent) => {
    const { words: asked, below: belowCards } = readCards(sent.text ?? "");
    return asksSize([asked, belowCards]);
  });
  const settlesSizes = requestOpen && askedSize && asks.length > 1 && asks.every((ask) => ask.filters.size && piecesNamed([ask.filters], inView).length === 1);
  const surelyFor = (said: string): CatalogItem[] => {
    if (awaitsPiece || unknownPicks.length || isVague() || buysPicture(said) || /\b(?:bulk|wholesale)\b/i.test(`${said} ${words}`)) return [];
    const certain = firstWith(() => (said === text ? taken.pieces : []), () => piecesIn(said), () => coded, () => recognised);
    const pieces = certain.length ? certain : hasPhoto || ofPicture ? [] : piecesMeant().pieces;
    return (pieces.length > 1 && !certain.length && !wantsAll && !settlesSizes) || pieces.some((piece) => pricesDiffer(whichOf(piece))) ? [] : pieces;
  };
  // The same with sizes and numbers, to say right away what of it is in stock (stock.ts).
  const wishesOf = (said: string, byModel: boolean): Wish[] => {
    const pieces = surelyFor(said);
    const beside = (byModel && wantedIn(said, piecesIn)) || [];
    return pieces.flatMap((piece): Wish[] => {
      // A design's name alone doesn't tell its colour.
      const colours = catalog.filter((other) => other.name.trim() === piece.name.trim() && productLabel(other) !== productLabel(piece));
      const [one, ...others] = colours.length
        ? firstWith(...[coded, inView].map((known) => () => known.filter((other) => other === piece || colours.includes(other))), () => [piece, ...colours].filter(({ color }) => color && namedAt(nameWords(said), nameWords(color)) >= 0))
        : [piece];
      if (!one || others.length) return [];
      const own = beside.find((wanted) => wanted.piece === piece);
      const theirs = sizeFor(one)?.label ?? missingSize(one);
      // "L aur M": both for one piece, and nobody can tell which one is for what among several.
      const written = asks.length < 2 ? sizesSaid(words, inNumbers(one)) : [];
      const named = own?.sizes.length ? own.sizes : written.length < 2 ? (theirs ? [theirs] : []) : pieces.length > 1 ? [] : written;
      const sizes = sizePicker(one, sizeGuide) ? named.map((size) => sizeIn(one, size)?.label ?? size) : [];
      // Several of one name and price look the same to them: the one that has it.
      const same = whichOf(one);
      const product = same.find((other) => sizes.some((size) => hasSizeInStock(other, size))) ?? same.find((other) => hasUnknownSizes(other)) ?? same.find(isInStock) ?? one;
      return [{ product, sizes, quantity: (pieces.length === 1 ? countOf(piece) : undefined) ?? own?.quantity, colour: colourWanted([product]) }];
    });
  };
  const soldOutOf = (wishes: readonly Wish[]) => (wishes.some(({ product }) => isInStock(product)) ? [] : wishes.map(({ product }) => product));
  // What an order in these words, or in the model's for it, is for. Null when code can't tell, or one of them can't be
  // had: the model then asks, or the team hears of it.
  const linesOf = (said: string, byModel: boolean): OrderLine[] | null => {
    const pieces = desk ? surelyFor(said) : [];
    if (!pieces.length || pieces.length > MAX_LINES) return null;
    const [first] = pieces;
    const inReason = byModel ? wantedIn(said, piecesIn) : [];
    if (!inReason) return null;
    // "2 L aur 1 M": every size has a number of its own.
    const counts = pieces.length === 1 && inReason.length < 2 && sizePicker(first!, sizeGuide) ? countsBySize(words) : null;
    if (counts) {
      const lines = counts.map(({ size, quantity }) => linesFor({ piece: first!, sizes: [size], quantity }));
      return lines.every((some) => some.length === 1) ? lines.flat() : null;
    }
    // Their own number goes before the model's.
    const counted = countOf(first!, sizesSaid(words, inNumbers(first!)).length < 2);
    const wanted: Wanted<CatalogItem>[] =
      inReason.length > 1 ? inReason : inReason.length ? [{ ...inReason[0]!, quantity: counted ?? inReason[0]!.quantity }] : pieces.map((piece) => ({ piece, sizes: [], quantity: pieces.length === 1 ? counted : undefined }));
    if (!inReason.length) {
      // "Dono", "ye 2 piece": one of each. Any other number for several pieces, or several sizes, only the model tells apart.
      if (pieces.length > 1 && counted !== undefined && counted !== 1 && counted !== pieces.length) return null;
      if (asks.length < 2 && sizesSaid(words, pieces.some(inNumbers)).length > 1) return null;
    }
    const lines = wanted.map(linesFor);
    return lines.every((some) => some.length > 0) && lines.flat().length <= MAX_LINES ? lines.flat() : null;
  };
  const take = (lines: OrderLine[], chest = fit?.chest) =>
    desk!.take(lines, { onTop: wantsOnTop(words), another: order !== null || answersSize || wantsNewOrder(words), chest, colour: colourWanted(lines.flatMap(({ productId }) => products.get(productId) ?? [])), uncounted: uncounted(lines) });

  // From the website's button, or its size was just settled: the pieces that can go, all of them or none.
  const ready = desk && order && !wantsHuman && !order.pieces.some((piece) => piece.status === "help") ? order.pieces.filter((piece) => piece.status === "ready" || piece.status === "check") : [];
  if (ready.length) {
    const lines = ready.flatMap(({ product, size }) => linesFor({ piece: product, sizes: size ? [size] : [], quantity: ready.length === 1 ? quantityOf(words, product) : undefined }));
    if (lines.length === ready.length) took = await take(lines, ready.find((piece) => piece.chest !== undefined)?.chest ?? fit?.chest);
  }
  // The rest of it: a size to settle first, or sold out.
  const notTaken = took ? order!.pieces.filter((piece) => !ready.includes(piece)) : (order?.pieces ?? []);
  const left = order && notTaken.length ? { ...order, pieces: notTaken } : null;
  const orderReply = left && dressed([siteOrderReply(left, detectedLanguage, status, { similarFollows: similar !== null, checkedNow, colour: colourWanted(left.pieces.map(({ product }) => product)) })], detectedLanguage)[0]!;
  if (took && !left && !saysMore(order!) && !hasPhoto && !unopened) return answerFromDesk();

  // "Ye L mein order kar dein" and nothing else to answer: the desk's messages say it all, without the model.
  const onlyOrders =
    desk !== null && orders && !lacking && !wantsHuman && !hasPhoto && !unopened && decides && !asksBesides(words) && !topics.length && !shopTopicsIn(words).length && !wantsPhoto &&
    (coded.length > 0 || !namesOther || productsIn(words, refs.byRef.values()).length > 0);
  const orderedNow = onlyOrders ? linesOf(words, false) : null;
  if (orderedNow) took = await take(orderedNow);
  if (orderedNow && took) return answerFromDesk();

  // ---- An order the team confirms, where the bot takes none itself (order-request.ts).

  // As soon as a message settles the piece and its size, code hands the order over and tells them where it stands, whatever
  // the model would make of it: nobody asks for the size again or sends them to a page for it.
  const [onePiece, ...otherPieces] = about;
  const theirPiece = onePiece && !otherPieces.length && (askedSize || theyNamed.includes(onePiece) || picked === onePiece || quoted.length === 1 || Boolean(request?.pieces.some(({ piece }) => piece.id === onePiece.id)));
  // "1-2 years" after "starz kid trouser", or once we had asked for it. "L mein hai" only asks.
  const settlesSize = onlySize && sized.length === 1 && Boolean(theirPiece) && !asksIfItComes(words);
  // "Doosri wali", when we had asked which one they order.
  const settlesPiece = askedWhich && placed.length === 1 && wantsToOrder(lastSaid) && !asksAboutOrder(lastSaid);
  // "Doosri wali" is a place here, no other piece.
  const asksMore = !takesOffer && !settlesSizes && (asksBesides(words) || topics.length > 0 || shopTopicsIn(words).length > 0 || wantsPhoto || asksChart || (placed.length ? showsMore : elsewhere));
  // The chest they send for the order before is no new one.
  const onlyChest = chestForOrder && !wantsToOrder(text);
  // "Order cancel kar dein" orders nothing.
  const undoes = wishAfterwards(words, null, false) !== null;
  const wished = !desk && !order && !wantsHuman && !lacking && !hasPhoto && !unopened && !asksMore && !onlyChest && !undoes && (orders || settlesSize || settlesSizes || settlesPiece || takesOffer) ? wishesOf(text, false) : [];
  // In stock, in that size as far as anybody knows, and as many as there are.
  const canGo = ({ product, sizes, quantity = 1 }: Wish): boolean => {
    const unrecorded = hasUnknownSizes(product);
    return (
      isInStock(product) && (sizes.length > 0 || !sizePicker(product, sizeGuide)) && (unrecorded || sizes.every((size) => hasSizeInStock(product, size))) &&
      (sizes.length < 2 || quantity === 1 || quantity === sizes.length) && quantity <= piecesLeft(product, sizes.length === 1 && !unrecorded ? sizes[0] : undefined)
    );
  };
  // Of what they take from an offer, only the size may still be missing: it is asked for right here.
  // What goes by the waist is asked for it, unless they ever named one: an L was for a hoodie.
  const isWaist = (size?: string) => /^\d{2}$/.test(size ?? "");
  const namedWaist = asks.some((ask) => isWaist(ask.filters.size)) || [words, ...wroteBefore].some((said) => readWaist(said) !== undefined || isWaist(extractFilters(said).size));
  const inWords = takesOffer && !filters.size && !namedWaist ? wished.map((wish) => (goesByWaist(wish.product) ? { ...wish, sizes: [] } : wish)) : wished;
  const sizeless = (takesOffer ? inWords : []).flatMap(({ product, sizes }) => {
    const picker = isInStock(product) && !sizes.length ? sizePicker(product, sizeGuide) : null;
    return picker ? [{ product, picker }] : [];
  });
  const lacksOnlySize = (wish: Wish) => sizeless.some(({ product }) => product === wish.product);
  const settled = inWords.length <= 3 && inWords.every((wish) => canGo(wish) || lacksOnlySize(wish)) ? inWords.filter(canGo) : [];
  const fresh = settled.filter((wish) => !requestOpen || !hasAlready(request, wish));
  const sentTexts = () => rows.flatMap((row) => (row.direction === "outbound" ? [row.text ?? ""] : []));
  // What they say by it goes to the team as well, unless that is known there.
  type Call = { reason: string } & Pick<Parameters<typeof renderSupportAlert>[0], "title" | "before" | "pieces" | "heading" | "colour">;
  // The reason names the size already: below it stands what it measures, where that is written down.
  const inSizeFor = (product: CatalogItem, size: string | undefined) => {
    const choice = sizeIn(product, size);
    const fits = (choice && measuresOf(choice)) || undefined;
    return { product, inSize: size, ...(fits ? { size, fits } : {}) };
  };
  const callAbout = async (call: Call, pieces: readonly CatalogItem[]): Promise<OutboundAction> => {
    const alert = textAction(
      deps.supportChatId,
      renderSupportAlert({
        chatId: message.chatId,
        phoneNumber: message.phoneNumber,
        displayName: message.displayName,
        customerName: contact?.customerName ?? undefined,
        ...call,
        ...(pieces.some(usesChart) ? { chest: fit?.chest, chestSize: fit?.chartSize } : {}),
        ages: fit?.ages,
        spoken: message.spoken,
        tillQuietFor: tillQuiet && tillHeardAt ? describeWait(now.getTime() - Date.parse(tillHeardAt)) : undefined,
        lastMessage: written,
      }),
    );
    await callTeamIn(call.reason, alert.actionId, pieces.map(({ id }) => id));
    return alert;
  };
  const answerByCode = async (said: readonly string[], pieces: readonly CatalogItem[], call?: Call): Promise<BrainResponse> => {
    if (await ownerTookOver()) {
      run.outcome = "owner_took_over";
      return finish([]);
    }
    const alerts = call ? [await callAbout(call, pieces)] : [];
    run.outcome = call ? "handoff" : "reply";
    run.candidateProductIds = pieces.map(({ id }) => id);
    await repository.saveCustomerDetails(message.chatId, { language: ownLanguage ?? (!chatLanguage ? detectedLanguage : undefined) }).catch(() => undefined);
    const [first] = pieces;
    if (first && first.id !== conversation.activeProductId) await repository.rememberProduct(conversation.id, first.id).catch(() => undefined);
    refreshSummary();
    return finish(capActions([...dressed(said, detectedLanguage).map((one) => textAction(message.chatId, one)), ...alerts], message.chatId));
  };
  // Then, like a good salesperson, one more thing: what is worn with it, and the same piece for the other child they shop
  // for. Not to someone who is cross, nor what they have already.
  const offerWith = (ordered: readonly { product: CatalogItem; sizes: readonly string[]; quantity?: number }[]): Suggestion | null => {
    const [first] = ordered;
    if (!first || !mayOffer(rows) || complains(words) || asksOfRequest(words, { how: false, placed: false }) === "told") return null;
    const all = [...ordered, ...(requestOpen ? request.pieces.map(({ piece, sizes, quantity }) => ({ product: piece, sizes, quantity })) : [])];
    const ages = first.sizes.flatMap(agesIn);
    const known = all.flatMap(({ sizes }) => sizes.flatMap(agesIn));
    const roles = new Set(all.map(({ product }) => roleOf(product)));
    const suits = (product: CatalogItem) =>
      isForKids(product) ? (ages.length ? comesInOneOf(product, ages) : comesIn(product)) : fit?.size && goesByChest(product) && !hasUnknownSizes(product) ? hasSizeInStock(product, fit.size) : undefined;
    const others = catalog.filter((product) => !roles.has(roleOf(product)));
    const had = [...recentCards, ...all.map(({ product }) => product.id)];
    // Something they haven't read about just now, as long as there is any.
    const justListed = lastReplies(before, 2).flatMap((reply) => reply.flatMap((sent) => productsInBotText(sent.text ?? "", catalog)));
    const items = firstWith(...[[...had, ...justListed], had].map((left) => () => goesWith(first.product, others, { styleOf, comesIn: suits, now, exclude: new Set(left) })));
    const taken = Math.max(first.quantity ?? 1, first.sizes.length);
    const siblingAge = isForKids(first.product) && piecesLeft(first.product) > taken ? fit?.ages?.find((age) => !known.includes(age) && fitsAge(first.product, age) !== false) : undefined;
    const total = all.reduce((sum, { product, sizes, quantity }) => sum + product.pricePkr * Math.max(quantity ?? 1, sizes.length), 0);
    const missing = shop.freeDeliveryFromPkr !== null && shop.deliveryFeePkr !== 0 ? shop.freeDeliveryFromPkr - total : 0;
    const offer = orderOffer({
      language: detectedLanguage,
      items,
      siblingAge,
      // Only when what is offered would do it.
      toFreeDelivery: missing > 0 && missing <= items.reduce((sum, { pricePkr }) => sum + pricePkr, 0) ? missing : undefined,
      siteUrl,
    });
    if (offer) run.diagnostics = { ...run.diagnostics, offered: [...offer.productIds.map(label), ...(siblingAge === undefined ? [] : [`same for ${siblingAge}`])] };
    return offer;
  };
  if (fresh.length) {
    const pieces = fresh.map(({ product }) => product);
    const inChat = orderInChat(fresh, sizeGuide, fit?.chest);
    const colour = colourWanted(pieces);
    // What the team has of them stays, unless this is the same piece in another size.
    const kept = requestOpen ? { pieces: takesOffer || wantsOnTop(words) ? request.pieces : request.pieces.filter(({ piece }) => !pieces.some(({ id }) => id === piece.id)) } : { pieces: [] };
    const changes = requestOpen && kept.pieces.length < request.pieces.length;
    const invite = !sizeless.length && fit?.chest === undefined && pieces.some(goesByChest) ? (chestInvite(detectedLanguage, sentTexts()) ?? undefined) : undefined;
    run.diagnostics = { ...run.diagnostics, orderInChat: inChat.pieces.map((piece) => `${piece.product.sku} ${piece.size ?? "-"} ${piece.status}`) };
    // Two of one name and price look the same to them: the team hears of both.
    const wanted = fresh.flatMap(({ product, sizes }) => whichOf(product).flatMap((piece) => (sizes.length ? sizes : [undefined]).map((size) => inSizeFor(piece, size))));
    const next = sizeless.length ? null : offerWith(fresh);
    const state = [siteOrderReply(inChat, detectedLanguage, status, { checkedNow, colour, invite }), kept.pieces.length ? alongWith(kept, detectedLanguage) : ""].filter(Boolean).join("\n\n");
    return answerByCode([state, ...(next ? [next.text] : []), ...(sizeless.length ? [askTheirSize(sizeless, detectedLanguage)] : [])], pieces, {
      title: !requestOpen ? "New order request from the chat" : changes ? "Their order request has changed" : "One more piece for their order request",
      reason: orderReason(inChat, piecesForTeam(kept.pieces, catalog), catalog),
      pieces: wanted,
      heading: fresh.some(({ product }) => whichOf(product).length > 1) ? "They may mean:" : undefined,
      colour,
      before: requestOpen ? piecesForTeam(request.pieces, catalog) : undefined,
    });
  }

  if (sizeless.length && !settled.length) return answerByCode([askTheirSize(sizeless, detectedLanguage)], sizeless.map(({ product }) => product));
  // Asked once: a second "haan" names none either.
  if (taken.which && !lastReplyMessages(rows).some(({ text: sent }) => sent && asksWhichOne(sent))) return answerByCode([whichOffered(offer!, detectedLanguage, siteUrl)], []);
  // "Nahi bas" turns down what was offered on top, not the order.
  if (requestOpen && !order && !hasPhoto && !unopened && !wantsHuman && !orders && turnsDown(words, offer?.pieces, teamHas) && (offer || saysEnough(words) || namesKind(words)))
    return answerByCode([`${ALL_RIGHT[detectedLanguage]}\n\n${requestInShort(detectedLanguage, status)}`], request.pieces.map(({ piece }) => piece));
  if (requestOpen && !order && !hasPhoto && !unopened && !orders && onlyThanks(words)) return answerByCode([thanksToo(detectedLanguage)], request.pieces.map(({ piece }) => piece));
  // "Soch ke batata hun": no pressure, and nothing to look up.
  if (!order && !heard && !hasPhoto && !unopened && !wantsHuman && !coded.length && !orders && !desk?.open && !topics.length && !shopTopicsIn(words).length && comesBackLater(words))
    return answerByCode([takeYourTime(detectedLanguage)], []);

  // What they want of the order the team has, now that it's sent: to cancel or change it, or where it goes.
  const ofRequest = requestOpen && !order && !wantsHuman && !hasPhoto && !unopened;
  const afterwards = ofRequest ? wishAfterwards(words, null, lastReplyMessages(rows).some((sent) => tellsState(sent.text ?? ""))) : null;
  // "Hoodie nahi chahiye ab", of a piece they ordered.
  const dropsPiece = ofRequest && !afterwards && namesKind(words) && turnsDown(words, teamHas);
  const wishOf: WishOf | null = dropsPiece ? (request!.pieces.length > 1 ? "change" : "cancel") : afterwards && afterwards.wants !== "refund" ? (afterwards.wants === "cancel" ? "cancel" : "change") : ofRequest && !orders && holdsDetails(words) ? "details" : null;
  const requestPieces = () => request!.pieces.map(({ piece }) => piece);
  const inRequest = () => request!.pieces.slice(0, 5).map(({ piece, sizes: [size] }) => inSizeFor(piece, size));
  const wishTitle = { cancel: "They want to cancel their order request", change: "They want to change their order request", details: "Details for their order request" };
  if (wishOf && (dropsPiece || !(afterwards?.rest || asksMore)))
    return answerByCode([wishPassedOn(request!, wishOf, detectedLanguage, status)], requestPieces(), { reason: wishReason(request!, wishOf, catalog), title: wishTitle[wishOf], pieces: inRequest() });

  // "Size bata chuka hun", "order ka button kahan hai?", "confirm kab hoga?", or the very same order again: the state once
  // more, and never a page to order it on. A team that hasn't answered for a while hears of it again.
  const kindsInRequest = () => requestPieces().flatMap((piece) => [...garmentsOf(piece)]);
  const namesAnother = () =>
    coded.length > 0 || productsIn(words, catalog).some((product) => !requestPieces().includes(product)) ||
    (filters.category !== undefined && filters.category !== "kids" && !kindsInRequest().some((kind) => kind === filters.category || sameFamily(CATEGORY_FAMILIES, kind, filters.category!)));
  const asksOf = ofRequest && !wishOf ? (asksOfRequest(words, { how: asksHow, placed: asksAboutOrder(text) }) ?? (!onlyChest && (settled.length || (orders && !namesAnother())) ? "state" : null)) : null;
  const waitedLong = openRequest !== null && (Boolean(openRequest.notificationError) || (status.open && Date.now() - Date.parse(openRequest.requestedAt) > REMIND_AFTER_MS));
  const stateAgain = asksOf
    ? stateOfRequest(request!, asksOf, detectedLanguage, status, {
        lately: wordsOfLastReplies(rows, 3),
        reminded: waitedLong,
        unrecorded: request!.pieces.flatMap(({ piece, sizes }) => (hasUnknownSizes(piece) ? sizes : [])),
      })
    : null;
  const stillWaits = (): Call => ({ reason: waitsReason(request!, catalog), title: "Still waiting: they ask about their order request", pieces: inRequest() });
  if (stateAgain && !onlyChest && !topics.length && !shopTopicsIn(words).length && !wantsPhoto && !asksChart && (!elsewhere || asksOf !== "state") && !namesAnother())
    return answerByCode([stateAgain], requestPieces(), waitedLong ? stillWaits() : undefined);
  // Only a name and address, and nobody knows yet what for: they are kept for the order (setAside).
  const onlyDetails = desk !== null && !site && !heard && !words && theirs !== "" && !orders && !hasPhoto && !unopened;

  // Mostly a screenshot from one of the shop's videos: which piece is it, and what does it cost? (pictures.ts)
  const asksWhichPiece = !order && !coded.length && (unknownPicks.length > 0 || (hasPhoto && !photoMatch));
  const ofVideo = fromVideo || unknownPicks.length > 0;
  const pictureTeamLine = (language: Language) => (handoffPending ? pictureTooLine(language, ofVideo) : teamTopicLine("picture", language, status));
  let agentResult: AgentResult | undefined;
  let rejected: AgentRejectedError | undefined;
  // Every model call, e.g. "gemini-flash-latest 429 daily quota 612ms": explains slow or rules-only replies.
  const attempts: string[] = [];
  let aiComesBack = false;
  if (deps.agent && !onlyUnopened && !onlyDetails && (!order || saysMore(order) || hasPhoto)) {
    const notes: string[] = [];
    if (order)
      notes.push(
        `They sent an order with the website's order button (${teamLines(order).join("; ")}). ${[orderReply && `The shop's answer to it goes out right before yours: "${orderReply.replace(/\s*\n+\s*/g, " / ")}".`, took && "The system takes the order, right below your message."].filter(Boolean).join(" ")} Their new message below is only what they typed along with it: answer just that, in one short message. Don't repeat the order or that the team will confirm it, don't call it placed or confirmed, don't ask for a size, send no cards unless they ask to see something, and leave handoff.requested = false unless they need the team for something else (the team is told about the order by itself).`,
      );
    if (heard) notes.push("Part of their message was for the order that is open: the system answers that part right below your message. The new message below is only what is left of it: answer just that, and say nothing about the other part.");
    if (sentDetails)
      notes.push(
        `They also sent a name or address for the parcel: the system keeps it for their order. Don't repeat it and don't ask for it.${orders ? "" : " Which piece it is for isn't clear yet: ask for that in a few words, unless their message says so."}`,
      );
    const theirOrder = desk?.about();
    if (theirOrder)
      notes.push(
        `THEIR ORDER: ${theirOrder}. When they ask about it, answer from this alone${desk!.settled ? `, naming it as #${desk!.settled}` : ""}${desk!.teamWrote ? ", and from what the owner has written to them in this chat since, which counts more" : ""}. Anything it doesn't say (a day, a change after paying, a problem) only the team knows: handoff.requested = true, reason "Asks about their order #${desk!.numbers[0]}". The system itself asks for what the order still needs: don't ask for it.`,
      );
    if (ingested.firstContact && !orderReply) notes.push("This is the customer's very first message: briefly mention you're the shop's automated assistant and that they can ask for a person anytime.");
    if (wantsHuman && !handoffPending) notes.push("The customer is asking for a person or a call. The team is being notified automatically: set handoff.requested=true, acknowledge it naturally, and still answer anything else they asked.");
    if (late && !orderReply) notes.push(`They sent this ${describeWait(waitedMs)} ago and are only now getting an answer (the assistant was offline): start your first message with a short apology for the late reply, in their language.`);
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
        `Their new message is ${ordering ? "an order with" : "only"} their size, for ${pieces.length > 1 ? "the pieces" : "the piece"} you just showed (${pieces.map(({ ref }) => ref).join(", ")}): it is not a search for others. ${tagged.length ? `Answer about ${pieces.length > 1 ? tagged.map(({ ref }) => ref).join(", ") : "that one"} with ${tagged.map(({ ref, size }) => `{{size:${ref}:${size}}}`).join(" ")}${inLetters}. ` : ""}${toCheck.length ? `The sizes of ${toCheck.map(({ ref }) => ref).join(", ")} aren't recorded: say once, for all of them together and without a size tag, that they are in stock and that the team only checks the size. ` : ""}${next} Don't search for, show or suggest other pieces instead, even if the sizes aren't recorded.`,
      );
    }
    const openChoice = orders ? toChooseFrom(text) : [];
    if (openChoice.length)
      notes.push(
        `The shop has ${openChoice.length} pieces of the name they gave: ${withPrices(openChoice)}. They haven't said which one: send their cards (show_products), which number them and give each price, and ask which one they want without typing a price. Don't hand the order over yet (handoff.requested = false).`,
      );
    // Picked before the last reply, which had no cards.
    if (picked && !site && !namesOther && !filters.color && inView.length === 1 && inView[0] === picked && !lastSent.length && !quoted.length)
      notes.push(`Of the pieces they were shown before, they picked ${refFor(refs, picked)}: that's the one they mean, so don't ask which one again.`);
    if (lacking) {
      const ref = refFor(refs, lacking.product);
      notes.push(
        `They want ${ref} in size ${lacking.size}, which it doesn't have: say so and which sizes it has, with {{size:${ref}:${lacking.size}}} and {{sizes:${ref}}}, and ask which of those they want${siteUrl ? `, with its order link {{order:${ref}}}` : ""}. Don't hand the order over yet (handoff.requested = false).`,
      );
    }
    if (chestForOrder)
      notes.push(
        `They sent their exact chest (${fit!.chest} in) for the order the team already has: the system passes it on and adds it below your message. Thank them in a few words; don't ask for a size, and don't repeat the order.`,
      );
    if (sizeWaits)
      notes.push("They want to order a piece, you asked for their size, and they asked this first: answer it, then ask for the size once more, as your only question.");
    if (sizeToOrder && !sized.length) {
      const check = sizeToOrder.state === "check";
      notes.push(
        `They want to order ${refFor(refs, toOrder!)} and already told you their size for it: ${sizeToOrder.label}. Don't ask for it again: hand the order over now (handoff.requested = true, reason "Wants to order: <item>, size ${sizeToOrder.label}${check ? " (check the size)" : ""}")${desk ? "" : ` and say the team will ${check ? "check the size and " : ""}confirm it with them in this chat`}.`,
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
    if (unknownPicks.length)
      notes.push(
        `They want ${pieceInPicture}, of the pieces you saw in it. Nobody has recognised it yet, so you can't tell which of the shop's pieces it is: don't say that a piece is the one, nor that the shop doesn't have it. Put the closest pieces from the data in show_products, call them the closest you have and ask whether it's one of them. The team gets the video from here and tells them in this chat which piece it is: leave handoff.requested = false${orders ? ", also for their order: the system passes it on" : ""}.`,
      );
    else if (asksWhichPiece)
      notes.push(
        `They sent a ${fromVideo ? "video (the picture shows moments of it)" : "picture"}${text ? "" : " and wrote nothing with it"}: they want to know whether the shop has this piece, its price and its sizes. Fill ${fromVideo ? "picture.pieces with every different piece in it, in the order they come, each in a few English words (kind, colour, brand, print; the same piece seen again is one; [] when it shows no clothes)" : `picture.shows with the piece you see, in a few English words (kind, colour, brand, print; "" when it shows no clothes)`}, and picture.text with the words written in it ("" when there are none). ${
          referencePhotos.length
            ? `Only when the shop photo of ${referencePhotos.map(({ ref }) => ref).join(" or ")} shows the very same piece, say that this is the one, send its card and ask for their size. Otherwise you`
            : "No shop photo shows it, so you"
        } can't tell which of the shop's pieces it is: don't say that a piece is the one, nor that the shop doesn't have it. search_products for what you see, put the closest pieces in show_products, call them the closest you have and ask whether it's one of them. The team gets the picture from here and tells them in this chat which piece it is: leave handoff.requested = false. When the words in the picture name a piece in the data, or have its code, it is that piece. "Ye" or "this" in their message is the piece in the picture, never one you showed before. When it shows no clothes, just answer what it's about.${fromVideo ? " When it has several pieces and they didn't say which one, ask that before any size." : ""}`,
      );
    if (awaitsPiece)
      notes.push(
        `The team is still finding out which piece their last picture shows. A price, a size, an order, "ye" or "this" in their message is about that piece, never one you showed before it: don't answer with another. ${orders ? `Hand their order over (handoff.requested = true, reason "Wants to order ${pieceInPicture}", with their size if they said one) and say the team will confirm it in this chat.` : "When it's about that piece, say in a few words that the team will tell them in this chat."}`,
      );
    if (unopened)
      notes.push(
        `They also sent a ${unopened === "voice" ? "voice note that nobody could make out" : `${unopened} that didn't open`}. Right below your message the system says so and that the team will ${unopened === "voice" ? "listen to" : "look at"} it: don't mention it, and leave handoff.requested = false unless they need the team for something else.${ofPicture ? ' "Ye" or "this" in their message is the piece in it, never one you showed before: give no price, size or card for that.' : ""} Answer what they wrote; when that is only about it, just say in a few words that you're glad to help.`,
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
    if (looksAsked.length > unseen.length)
      notes.push(`They ask about a piece they were shown. ${about.map((product) => looksAsked.flatMap((wish) => (grants(product, wish) === undefined ? [] : [`${refFor(refs, product)}: ${wishLabel(wish, "en")}? ${grants(product, wish) ? "yes" : "no"}`])).join(", ")).filter(Boolean).join("; ")} (${about.map(lookOf).join("; ")}). Tell them that in a few words.`);
    const closestFound = (search?.matches.length ? search.matches : (search?.alternatives ?? [])).slice(0, 3).map(({ product }) => product);
    const missing = forTeamOnly.length ? [] : gapsIn(closestFound);
    if (missing.length) notes.push(gapNote(missing, closestFound, detectedLanguage));
    if (more)
      notes.push(
        more.matches.length
          ? followUp === "outfit"
            ? `They ask what goes with ${refFor(refs, about[0]!)}: the keyword matches are worn with it, by the same person. Send up to three in show_products and say in a few words why they go together.`
            : salesPicks.length && followUp === "cheaper"
              ? "They find it too expensive, and nothing like it costs less: the keyword matches are another kind of piece that does the same job for less. Say so in a few words, without a price, and send up to three in show_products."
              : `They want to see ${followUp === "cheaper" ? "cheaper" : oneColour ? "other colours, which this design doesn't have, so other" : "more"} pieces like the ones you showed: the keyword matches are those, none of them shown to them yet. Send up to three in show_products.`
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
    const stateNote = requestOpen
      ? `The team has this customer's order request and will confirm it here in this chat; nobody has replied yet. It is for: ${piecesForTeam(request.pieces, catalog)}. Its piece and size are settled: never ask for them again, never say that something is still missing, and give no link, page or button for it, as there is nothing left to press or send. The system tells them where it stands. Keep helping with everything else, and show other pieces they ask for. When they want another piece as well, hand that one over as always (handoff.requested = true, only for the new piece); otherwise don't request the team again.`
      : teamHasOrder
        ? "The team was already notified about this customer and will reply in this chat; nobody has replied yet. Keep helping and reassure them; do not request again."
        : handoffPending
          ? `The team was already asked for this customer ("${flattenUntrusted(openRequest?.reason ?? "").slice(0, 160)}") and will answer that in this chat: don't request it again. When they want to buy a piece, hand that order over as always.`
          : "You are answering this customer.";
    // For a reply that points at pieces and forgets them: those of the search they haven't just been sent.
    const toShow = (search?.matches ?? []).map(({ product }) => product).filter((product) => isInStock(product) && !recentCards.has(product.id) && comesIn(product) !== false && (!audience || audience.fits(product))).slice(0, 3);
    if (!toShow.length && !search && asksForAnything(words)) toShow.push(...shopWindow.slice(0, 3));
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
      message: quotes.length && !quoted.length ? `(in reply to: "${quotes.map(unnamed).join(" / ").slice(0, 300)}") ${unnamed(words)}` : unnamed(words) || (words !== theirs ? DETAILS : ""),
      replyLanguage: namesLanguage ? undefined : { language: detectedLanguage, from: ownLanguage ? "message" : chatLanguage ? "chat" : "start", mixed },
      hasPhoto: Boolean(image),
      fromVideo,
      spoken: message.spoken,
    });
    // Budget counted from when the request arrived, leaving room for the database writes after.
    const budgetMs = Math.min(deps.agent.budgetMs ?? 30_000, TURN_DEADLINE_MS - (Date.now() - startedAt) - 3_000);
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
        // The desk says itself how an order goes on.
        orderHandoff: desk ? undefined : (language) => teamTopicLine("order", language, status),
        takesOrders: desk !== null,
        bought: (reason) => wishesOf(reason, true).map(({ product }) => product),
        soldOut: (reason) => (order || wantsHuman ? [] : soldOutOf(wishesOf(reason, true))),
        about: about.length === 1 ? about[0] : piecesOrdered.length === 1 ? piecesOrdered[0] : undefined,
        orderNumbers: desk ? [...desk.mayRepeat, ...trackingIn(history)] : undefined,
        settledOrder: desk?.settled,
        styles,
        resend,
        requested,
        askedFor,
        needsChoiceFirst: (reason) => {
          if (order || wantsHuman || !WANTS_TO_ORDER_REASON.test(reason)) return false;
          const open = toChooseFrom(reason);
          if (open.length) return `the shop has ${open.length} pieces of that name, ${withPrices(open)}, and the customer hasn't said which one they want: send their cards (show_products), which number them and give each price, and ask which one without typing a price`;
          return isVague() || (productsIn(reason, refs.byRef.values()).length > 1 && ![...wroteBefore.slice(-4), words].some((message) => WANTS_SEVERAL.test(readOrders(message).rest)));
        },
        needsSizeFirst: (reason) => !order && WANTS_TO_ORDER_REASON.test(reason) && waitingForSize(reason).length > 0,
        lacksSize: (reason) => {
          const found = !order && !wantsHuman && WANTS_TO_ORDER_REASON.test(reason) ? lackingOf(orderedIn(reason)) : undefined;
          return found && { ref: refFor(refs, found.product), size: found.size };
        },
        knownSize: sizeToOrder ? { ref: refFor(refs, toOrder!), name: productLabel(toOrder!), size: sizeToOrder.label } : undefined,
        replyIn: namesLanguage || mixed ? undefined : (ownLanguage ?? chatLanguage),
        // The team hears of their first order also while it still has a question of theirs.
        picture: asksWhichPiece && (image || unknownPicks.length) ? { asked: handoffPending && (!orders || teamHasOrder), wordless: !text, buys: orders, picked: unknownPicks.join("; "), teamLine: pictureTeamLine } : undefined,
        fromVideo,
        askTeam:
          !handoffPending && !wantsHuman && !asksWhichPiece && !hasPhoto && forTeamOnly.length
            ? { about: forTeamOnly.join(" and "), promise: photoWanted.length && forTeamOnly.length === 1 ? "that there's no photo here yet and the team will send one in this chat" : undefined, answered: (said) => saysOn(said, pieceAnswer.unknown, asksItsColour ? (filters.color ?? "") : undefined) === "said" || claimsAny(said, unseen) }
            : undefined,
        priceOf: priced.length && priced.length <= 3 ? priced.map((product) => refFor(refs, product)) : undefined,
        named: namedNow.length ? namedNow.map((product) => refFor(refs, product)) : undefined,
        found: toShow.length ? toShow.map((product) => refFor(refs, product)) : undefined,
        teamHasOrder: requestOpen,
        photoOf: photoHere.length ? photoHere.map((product) => refFor(refs, product)) : undefined,
        pricesKnown: !order && !forTeamOnly.length && !wantsHuman && !topics.includes("discount") && !topics.includes("bulk"),
        comesIn,
        isFor: audience,
        colourToCheck: forTeamOnly.length ? undefined : colourToCheck,
        wishes: forTeamOnly.length ? undefined : pieceWishes,
        severalKinds: Boolean(search?.kinds),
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
        ...(agentResult.picture ? { picture: agentResult.picture } : {}),
        search: search ? describeFilters(search) : null,
        attempts,
      };
    } catch (error) {
      run.errorCode = describeError(error);
      aiComesBack = willAnswerLater(error, attempts);
      if (error instanceof AgentRejectedError) {
        rejected = error;
        run.diagnostics = { ...run.diagnostics, issues: error.issues };
      }
      console.error("Agent failed", { conversationId: conversation.id, error: error instanceof Error ? error.message : String(error) });
    }
  }

  // An order the model made out in their message, or the rules in its place. Taken here, it needs nobody from the team.
  let handoff = agentResult?.handoff ?? rejected?.handoff ?? { requested: false, reason: "" };
  // A payment the model saw in their picture always reaches the team.
  if (agentResult && hasPhoto && !handoff.requested && agentResult.compose.actions.some((action) => action.type === "text" && seesPayment(action.text))) handoff = { requested: true, reason: "Sent a payment screenshot" };
  if (desk && !order && !took && !wantsHuman && !rejected?.askSize && !(await ownerTookOver())) {
    const byModel = handoff.requested && WANTS_TO_ORDER_REASON.test(handoff.reason);
    // A plain order counts also when the model let it go by.
    const plain = !agentResult || (answersSize && saysSize) || givesParcel || plainlyOrders(words);
    const lines = byModel ? linesOf(handoff.reason, true) : plain && orders && !lacking && decides ? linesOf(words, false) : null;
    if (lines) took = await take(lines);
    if (took && byModel && !MORE_THAN_AN_ORDER.test(handoff.reason)) handoff = { requested: false, reason: "" };
  }

  // Without the model the rules still hand the team what only the team can do: a question about an order they placed
  // and wanting to buy, unless the desk took it. One they haven't paid yet waits for them, and the desk says for what.
  const waitsFor = !agentResult && !order && !took && !wantsHuman && (asksAboutOrder(text) || ASKS_ABOUT_THEIRS.test(text)) && !complains(text) ? (desk?.waitsFor() ?? null) : null;
  const asksStatus = !agentResult && !order && !took && !waitsFor && (asksAboutOrder(text) || Boolean(desk?.teamWrote && asksIfDone(text)));
  // Nothing they want to buy is left: they hear it now, with pieces like it, and nobody from the team has to say so.
  const gone = agentResult || order || took || wantsHuman ? [] : rejected?.soldOut.length ? rejected.soldOut : orders && !lacking ? soldOutOf(wishesOf(text, false)) : [];
  const instead = gone.length ? suggestionFor({ language: detectedLanguage, cards: gone.slice(0, 1), catalog, exclude: new Set([...gone.map(({ id }) => id), ...recentCards]), styles, siteUrl }) : similar;
  const goneReply = gone.length ? dressed([soldOutAnswer(gone, detectedLanguage, checkedNow, instead !== null)], detectedLanguage)[0]! : undefined;
  // The AI will answer this later, better than the rules now. What needs no AI goes out at once: an order, its payment and
  // where it stands, a piece that is sold out, and calling a person.
  if (aiComesBack && waited.hold && !order && !heard && !took && !waitsFor && !gone.length && !wantsHuman && !unopened && !(await ownerTookOver())) {
    const held = await waited.hold({ errorCode: run.errorCode!, attempts, latencyMs: Date.now() - startedAt }).catch(() => false);
    if (held) return { eventId: message.eventId, duplicate: false, actions: [], waitMs: pauseAfter(triesOf(waited.turn) + 1, attempts), attempts };
  }
  const buying = !agentResult && orders && !lacking && !took && !gone.length;
  const sizeWanted = !took && (rejected?.askSize || buying) ? waitingForSize(text) : [];
  const asksSizeFirst = !agentResult && !took && Boolean(rejected?.askSize || sizeWanted.length);
  const orderForTeam = buying && !asksSizeFirst;
  // A question about the shop itself (delivery, returns…): the owner's own words, or the team when it isn't filled in.
  // Not when they name a piece by its code or send a photo: that piece comes first.
  const asksShop = !agentResult && (Boolean(order || took || waitsFor) || (!asksStatus && !buying && !asksSizeFirst && !coded.length && !hasPhoto));
  // "Payment mil gayi?" isn't about ways to pay, nor "kab tak ayega?" of an order the team has about the charge. To "order
  // kar dein, cash on delivery" the order itself is the answer.
  const aboutTheShop = (topic: string) => (topic === "payment" ? !waitsFor && !(took && choosesCash(words)) : !waitsFor || topic !== "delivery" || Boolean(desk?.open || shop.delivery));
  const shopAnswer = answerShopTopics(asksShop ? shopTopicsIn(words).filter(aboutTheShop) : [], shop, deliveryCharge(shop), words, offersCash(shop) ? cashTerms(shop.codUpToPkr, detectedLanguage) : "");
  const shopUnknown = shopAnswer.unknown.length > 0;
  const asksPiece = !agentResult && !order && !hasPhoto && !unknownPicks.length && !onlyUnopened && !asksStatus && !buying && !gone.length && !asksSizeFirst && !shopUnknown && forTeamOnly.length > 0;
  // Nobody can look at their picture without the AI, unless a shop photo is all but the same.
  const asksPicture = !agentResult && asksWhichPiece && !took && !wantsHuman && !asksStatus && !buying && !asksSizeFirst;
  // Something they wrote with their order that nobody read.
  let restUnread = false;
  let composed: ComposeResult;
  let language: Language;
  if (agentResult) {
    // "Order kar dein" and no more: the desk's messages are the answer.
    composed = took && !order && !asksBesides(words) && !agentResult.compose.cardActionIds.length ? { ...agentResult.compose, actions: [], links: [], namedProductIds: [], stockToldIds: [] } : agentResult.compose;
    language = agentResult.language;
    run.outcome = composed.shownProductIds.length ? "reply_products" : "reply";
  } else {
    language = detectedLanguage;
    const focus = meansThese.length === 1 ? meansThese[0] : ofPicture || awaitsPiece ? undefined : products.get(shownIds[0] ?? "");
    const focusRef = focus && refFor(refs, focus);
    const closest = confidentHit(semanticHits);
    const similarProduct = closest ? products.get(closest.id) : undefined;
    const photoProduct = photoMatch ? products.get(photoMatch.id) : undefined;
    const rulesDraft = (): DraftReply => fallbackDraft({
      text,
      language,
      firstContact: Boolean(ingested.firstContact),
      hasPhoto,
      fromVideo: ofVideo,
      // A handoff the model asked for still goes out when its reply was rejected, so the rules reply says so too.
      wantsHuman: wantsHuman || asksStatus || orderForTeam || shopUnknown || asksPiece || asksPicture || handoff.requested,
      shopAnswers: [...shopAnswer.known, ...(buying || asksStatus ? [] : pieceAnswer.known)],
      teamTopic: wantsHuman ? undefined : asksStatus ? "order_status" : orderForTeam ? "order" : shopUnknown ? "shop_info" : asksPiece ? (photoWanted.length && forTeamOnly.length === 1 ? "photo" : "piece") : asksPicture ? "picture" : undefined,
      handoffAlreadyPending: handoffPending,
      letsGo: desk?.unclear,
      unopened: Boolean(unopened),
      chestNoted: chestForOrder && ONLY_THEIR_CHEST.test(words),
      // "Last price?" has the price already.
      followUp: followUp ? { kind: oneColour ? "one_colour" : followUp === "price" && !priced.length ? "this" : followUp, refs: about.map((product) => refFor(refs, product)) } : undefined,
      colourToCheck,
      lacks: (shown) => {
        const pieces = shown.flatMap((ref) => refs.byRef.get(ref) ?? []);
        return gapLine(gapsIn(pieces), pieces, language) || undefined;
      },
      noneForAge: noneForAge ? childsAge : undefined,
      photosToCome,
      sizeFirst: asksSizeFirst
        ? {
            refs: sizeWanted.map((product) => refFor(refs, product)),
            by: sizeAskedBy(sizeWanted),
            which: sizeWanted.length > 1 && !wantsAll && naming.length < 2,
          }
        : undefined,
      sizeAgain: sizeWaits ? sizeAskedBy(waitingFor) : undefined,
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
      takesOrders: desk !== null,
      orderWaits: desk?.open ? (desk.waitsFor() ?? undefined) : undefined,
      late,
    });
    // An order's reply is written already; the rules only add what the shop says about delivery, payment and the like, and
    // that the team reads the rest.
    const known = [...shopAnswer.known, ...(took && !order ? pieceAnswer.known : [])];
    const teamReadsRest = (order ? saysMore(order) : took !== null && asksBesides(words)) && (shopUnknown || asksPiece || (!known.length && (took !== null || (left !== null && forTeam(left).length > 0))));
    restUnread = took !== null && teamReadsRest && !shopUnknown && !asksPiece;
    const answers = [...known, ...(teamReadsRest ? [restForTeam(language)] : [])];
    const asked = [...known, ...(shopUnknown ? [teamTopicLine("shop_info", language, status)] : [])];
    const draft: DraftReply =
      order || took
        ? { language, messages: orderReply ? answers : dressed(answers, language), showProducts: [] }
        : onlyUnopened
          ? { language, messages: [], showProducts: [] }
          : onlyDetails || waitsFor || goneReply
            ? { language, messages: goneReply || waitsFor ? (goneReply ? asked : dressed(asked, language)) : dressed([detailsKept(language)], language), showProducts: [] }
            : rulesDraft();
    composed = composeReply(
      { draft, chatId: message.chatId, refs, products, publicUrl, recentCards, customerText: words, siteUrl, sizeFor, styles, resend, requested, askedFor, allowedAmounts: policyAmountsOf(shop), allowedLinks: shopLinks(shop) },
      { sanitize: true },
    );
    run.outcome = order || took || onlyUnopened || onlyDetails || waitsFor || goneReply ? "reply" : "fallback";
  }

  if (await ownerTookOver()) {
    // Built before the owner started typing: sending it now would talk over them. They still hear of an order or a payment.
    run.outcome = "owner_took_over";
    return finish(await alertsOf(fromDesk(), true));
  }
  const chartFor = namesOther && search ? search.matches.map((hit) => hit.product) : about;
  const actions = [orderReply ?? goneReply, asksChart ? sizeGuideText(sizeGuide, language, chartFor) : undefined].flatMap((said) => (said ? [textAction(message.chatId, said)] : [])).concat(composed.actions);
  // Said by code, after what the model or the rules wrote. When that is nothing, this is also where they hear a sorry for
  // a late reply and, being new, who answers.
  const add = (...lines: string[]) => {
    const alone = !actions.some((action) => action.recipientChatId === message.chatId);
    actions.push(textAction(message.chatId, [alone && late && lateApology(language), ...lines, alone && ingested.firstContact && disclosure(language)].filter(Boolean).join("\n\n")));
  };
  const videoPieces = agentResult?.videoPieces;
  if (videoPieces) add(whichInVideo(videoPieces, language), ...(actions.length ? [] : [pictureTeamLine(language)]));
  if (waitsFor) add(waitsFor);
  // An address with a question, and nobody knows yet for which piece: the model asks, the rules do here.
  if (sentDetails && !agentResult && !onlyDetails && !orders && !took) add(detailsKept(language));
  if (unopened) add(unopenedLine(unopened, language, status));
  // The model leaves an order to the system, and this one couldn't be taken here.
  if (desk && agentResult && !took && handoff.requested && WANTS_TO_ORDER_REASON.test(handoff.reason) && !awaitsPiece && !asksWhichPiece) add(teamTopicLine("order", language, status));
  // Whether they can have what they want to buy: said now, from the till's stock, while the team still has the order to confirm.
  // Not again to a chest they send for the order before.
  const asksSizeOnly = handoff.requested && !WANTS_TO_ORDER_REASON.test(handoff.reason) && ASKS_SIZE_REASON.test(handoff.reason);
  const wishes: Wish[] = order || took || (stateAgain && settled.length) || (chestForOrder && !wantsToOrder(text)) ? [] : handoff.requested && (asksSizeOnly || WANTS_TO_ORDER_REASON.test(handoff.reason)) ? wishesOf(handoff.reason, true) : orderForTeam ? wishesOf(text, false) : [];
  // A piece whose stock the model still left to the team.
  const leftOpen = (agentResult?.leftOpen ?? []).filter(({ id }) => !composed.shownProductIds.includes(id));
  const theirSizeOf = (product: CatalogItem) => sizeFor(product)?.label ?? missingSize(product);
  // "5 piece mil jayenge?": more than there are of it, which nobody but the data knows.
  const asksFor = order || took || gone.length || wishes.length || leftOpen.length ? [] : surelyFor(words);
  const tooMany = asksFor.length === 1 ? asksFor.filter((piece) => isInStock(piece) && (countOf(piece, false) ?? 0) > piecesLeft(piece, theirSizeOf(piece))) : [];
  const inQuestion = [...leftOpen, ...tooMany];
  const stocked = [...wishes, ...inQuestion.map((product): Wish => ({ product, sizes: [theirSizeOf(product)].flatMap((size) => size ?? []), quantity: inQuestion.length === 1 ? countOf(product, false) : undefined, colour: colourWanted([product]) }))].flatMap((wish) => {
    const line = stockLine(wish, language, checkedNow);
    // Told already: by a tag of this reply, or word for word in the last one.
    const told = (line.startsWith("✅") && composed.stockToldIds.includes(wish.product.id)) || wordsOfLastReplies(rows, 1).some((said) => said.includes(line));
    return told ? [] : [line];
  });

  const teamOrder = left && forTeam(left).length ? left : null;
  // Another piece, or another size of it, than the order the team has; and what they want of that one, next to a question.
  const moreToOrder = requestOpen && WANTS_TO_ORDER_REASON.test(handoff.reason) && wishes.some((wish) => !hasAlready(request, wish));
  const handoffRequested = Boolean(teamOrder) || wishOf !== null || (stateAgain !== null && waitedLong) || wantsHuman || asksStatus || orderForTeam || shopUnknown || asksPiece || asksPicture || chestForOrder || restUnread || Boolean(unopened) || handoff.requested;
  // The team hears of every new order, even while it still has to answer this customer about something else.
  const newOrder = teamOrder !== null && !sentBefore(teamOrder, wroteBefore);
  // So does it of the first order in words after it was only asked a question.
  const pendingReason = openRequest?.reason ?? "";
  const firstOrder = handoffPending && !teamHasOrder && !(desk && WANTS_TO_ORDER_REASON.test(pendingReason)) && (orderForTeam || WANTS_TO_ORDER_REASON.test(handoff.reason) || buysPicture(handoff.reason));
  // The desk's own alert about this message may quote all of it: that is enough.
  const alreadyQuoted = !wantsHuman && !newOrder && !firstOrder && !chestForOrder && !unopened && fromDesk().some(({ alert }) => alert?.handoff && alert.quotes);
  // A payment the model made out in a picture goes to the team, whatever it was called in for before.
  const paysInPicture = desk !== null && PAYMENT_IN_PICTURE.test(handoff.reason) && !PAYMENT_IN_PICTURE.test(pendingReason);
  // Nor does a payment it still has to check keep a question from it.
  let alertDue = handoffRequested && !alreadyQuoted && (conversation.state === "bot_active" || newOrder || firstOrder || moreToOrder || wishOf !== null || (stateAgain !== null && waitedLong) || chestForOrder || paysInPicture || isDeskReason(pendingReason));
  if (handoffRequested && handoffPending && !alertDue && !alreadyQuoted) {
    // Already notified; page again only if that alert failed or has gone unanswered for hours
    // (never just because the lookup failed — that would spam the owner).
    alertDue = Boolean(openRequest && (openRequest.notificationError || Date.now() - new Date(openRequest.requestedAt).getTime() > REALERT_AFTER_MS));
  }
  if (inBurst && !composed.shownProductIds.length && !composed.namedProductIds.length && !alertDue) return saysNothing();
  // "Size L: chest 41-43 in, …", below the reply to an order.
  const measured: string[] = [];
  if (alertDue) {
    const rulesReason = wantsHuman
      ? "Customer asked for a person"
      : asksStatus
        ? "Asks about their order (AI unavailable)"
        : orderForTeam
          ? `Wants to order${awaitsPiece || unknownPicks.length || (ofPicture && !recognised.length && !coded.length) ? ` ${pieceInPicture}` : ""} (AI unavailable)`
          : shopUnknown
            ? `Asks about ${shopAnswer.unknown.join(" and ")} (not filled in under Shop info)`
            : asksPiece
              ? `Asks about ${forTeamOnly.join(" and ")} (AI unavailable)`
              : asksPicture
                ? `Sent a ${ofVideo ? "video" : "picture"}, which piece is it?${unknownPicks.length ? ` ${unknownPicks.join("; ")}` : ""} (AI unavailable)`
                : unopened
                  ? UNOPENED_REASON[unopened]
                  : restUnread
                    ? "Asks something along with their order (AI unavailable)"
                    : "Customer asked for a person";
    const agentReason = handoff.reason.trim();
    const withChest = chestForOrder && !WANTS_TO_ORDER_REASON.test(agentReason) ? chestSent(fit!.chest!, teamsOrder) : "";
    // The order they have with the team stands in the reason of whatever comes after it: only the last one is read back.
    const keptToo = request && !request.cancelled ? piecesForTeam(request.pieces, catalog) : "";
    const ofTheirRequest = wishOf ? wishReason(request!, wishOf, catalog) : stateAgain && waitedLong && !moreToOrder ? waitsReason(request!, catalog) : "";
    const reason = (teamOrder && orderReason(teamOrder, keptToo)) || ofTheirRequest || withChest || (moreToOrder ? `${agentReason}; ${keptToo}` : agentReason) || rulesReason;
    // What they want: what the reason names; for an order that names nothing, the cards they answered; else what they're
    // looking at now (this turn's cards, then the product under discussion, then recent ones).
    // An order that didn't say which card is about any of them, whichever the model picked.
    // What the model saw in a picture ("green hoodie") names none: the team hears which pieces came closest, if we showed any.
    const unknownPiece = asksWhichPiece && (/which piece is it\?/i.test(reason) || reason.includes(pieceInPicture));
    const wanted = unknownPiece || (WANTS_TO_ORDER_REASON.test(reason) && isVague()) ? undefined : productInReason(reason, refs);
    const named = unknownPiece ? [] : productsIn(reason, refs.byRef.values());
    const ofThatOrder = withChest !== "" && piecesOrdered.length > 0;
    const byName = (ofThatOrder ? piecesOrdered : named.length > 1 ? named : wanted ? [wanted] : []).map((piece) => (ofThatOrder && codedInOrder.length ? [piece] : whichOf(piece)));
    const answersCards = !unknownPiece && !wanted && !coded.length && !composed.shownProductIds.length && WANTS_TO_ORDER_REASON.test(reason);
    const { pieces: meant, heading } = byName.length ? { pieces: [...new Set(byName.flat())], heading: byName.some((pieces) => pieces.length > 1) ? "They may mean:" : undefined } : asksPiece ? { pieces: topicPieces, heading: namesOther ? "Shown for it:" : "They were just shown:" } : answersCards ? piecesMeant() : { pieces: [], heading: undefined };
    // The rules' reason names no piece: what they order, else what they have in front of them.
    const ordered = meant.length || unknownPiece ? [] : wishes.map(({ product }) => product);
    const inFront = meant.length || ordered.length ? [] : firstWith(() => coded, () => recognised, () => itemsOf(composed.shownProductIds), () => (unknownPiece ? [] : inView));
    const interested = [...new Set([...[...meant, ...ordered].map(({ id }) => id), ...codedIds, ...composed.shownProductIds, ...shownIds])].slice(0, 5);
    // "Black hoodie hai?", then an order: the team looks for the black one.
    const colourAsked = colourWanted(teamOrder ? coded : [...meant, ...ordered]);
    // The size they take in it. One the reason names goes before what they said earlier.
    const inReason = [...reason.matchAll(/\bsize\s+([\w/.-]+(?:\s+years?)?)/gi)].map((match) => match[1]!);
    const sizeKnown = (product: CatalogItem): { size?: string; fits?: string; inSize?: string } => {
      const known = sizeIn(product, desk?.sizeOf(product.id)) ?? sizeFor(product);
      const named = inReason.flatMap((size) => sizeIn(product, size) ?? []);
      const choice = !inReason.length ? known : named.length === 1 ? named[0] : named.find(({ label }) => label === known?.label);
      const fits = choice && measuresOf(choice);
      return choice ? { inSize: choice.label, ...(fits || !inReason.length ? { size: choice.label, fits: fits || undefined } : {}) } : {};
    };
    const inAlert = (meant.length ? meant : ordered.length ? ordered : inFront).slice(0, 5).map((product) => ({ product, ...sizeKnown(product), missing: missingSize(product) }));
    // An order in words: they see what their size measures, as one from the website shows it.
    if (!order && (chestForOrder || WANTS_TO_ORDER_REASON.test(reason))) {
      measured.push(...new Set(inAlert.flatMap(({ size, fits }) => (size && fits ? [sizeMeasures(size, fits, language)] : []))));
      // The size alone will do; their chest makes it surer.
      if (fit && inAlert.some(({ product, size }) => size && goesByChest(product))) {
        const chest = fit.chest === undefined ? chestInvite(language, rows.flatMap((row) => (row.direction === "outbound" ? [row.text ?? ""] : []))) : chestLine(language, fit.chest);
        if (chest) measured.push(chest);
      }
    }
    const alert = textAction(
      deps.supportChatId,
      renderSupportAlert({
        chatId: message.chatId,
        phoneNumber: message.phoneNumber,
        displayName: message.displayName,
        customerName: agentResult?.customer.name ?? rejected?.customer.name ?? contact?.customerName ?? undefined,
        reason,
        pieces: inAlert,
        closest: unknownPiece,
        ...(wishOf ? { title: wishTitle[wishOf] } : moreToOrder || (teamOrder && keptToo) ? { title: "One more piece for their order request", before: keptToo } : ofTheirRequest ? { title: stillWaits().title } : {}),
        ages: fit?.ages,
        ...(inAlert.some(({ product }) => usesChart(product)) ? { chest: fit?.chest, chestSize: fit?.chartSize } : {}),
        heading: ordered.length ? undefined : (heading ?? (inFront.length > 1 ? "They were just shown:" : undefined)),
        colour: colourAsked,
        // With an address they typed along, too.
        order: teamOrder ? { ...teamOrder, words: site ? site.words : teamOrder.words } : undefined,
        picture: hasPhoto || unknownPicks.length > 0,
        fromVideo: ofVideo,
        spoken: message.spoken,
        unopened,
        tillQuietFor: tillQuiet && tillHeardAt ? describeWait(now.getTime() - Date.parse(tillHeardAt)) : undefined,
        lastMessage: written,
      }),
    );
    await callTeamIn(reason, alert.actionId, interested);
    actions.push(alert);
    run.outcome = "handoff";
  }

  // What nobody wrote down for the bot, for /admin/questions: about the piece they ask of, of a wish that the pieces they got
  // may or may not have, and about the shop. Else the question as the model handed it to the team.
  const gotten = [...new Set([...composed.shownProductIds, ...composed.namedProductIds])].flatMap((id) => products.get(id) ?? []).slice(0, 5);
  const wantedOf = order ? [] : gotten.length ? gotten : pieceWishes.length || colourToCheck ? (search?.matches ?? []).slice(0, 3).map((hit) => hit.product) : [];
  const ofShop = asksAboutOrder(text) || saysPaid(words) || order || took ? [] : answerShopTopics(shopTopicsIn(words).filter(aboutTheShop), shop, deliveryCharge(shop), words, offersCash(shop) ? cashTerms(shop.codUpToPkr, language) : "").unknown;
  const unwrittenHere = together([
    ...(photoWanted.length ? [askedOf("photos", photoWanted)] : []),
    ...unseen.flatMap(({ wish }) => unwritten(wish, about)),
    ...pieceAnswer.unknown.map((topic) => askedOf(topic, topicPieces)),
    ...(asksItsColour ? colourless(about, filters.color) : []),
    ...gapsIn(wantedOf).flatMap(({ wish, state }) => (state === "unsure" ? unwritten(wish, wantedOf) : [])),
    ...(colourToCheck && !asksItsColour ? colourless(wantedOf, colourToCheck) : []),
    ...ofShop.map((topic) => askedOf(topic)),
  ]);
  const didntKnow = unwrittenHere.length ? unwrittenHere : handoff.requested && !order && !took && !wantsHuman ? inTheirWords(handoff.reason) : [];
  if (didntKnow.length) run.diagnostics = { ...run.diagnostics, unanswered: didntKnow };

  // They settled their size and the answer has no card or link: the piece's page with that size picked, so the order is
  // one tap away. Asked for the size of one of several pieces: each one's page, to pick it there.
  const unsized = asksSizeFirst && sizeWanted.length > 1 ? sizeWanted : [];
  // "Mera order kahan hai?", "payment kar di hai": they have ordered, and a link to order it once more would only confuse them.
  const hasOrder = Boolean(desk?.numbers.length) || (teamsRequest && HAS_THEIR_ORDER.test(openRequest?.reason ?? ""));
  const ofTheirs = speaksOfPlacedOrder(words, hasOrder) || saysPaid(words);
  const linkless = siteUrl && !teamHasOrder && !order && !took && !heard && !ofTheirs && !handoffRequested && !composed.cardActionIds.length && !composed.links.length;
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
  // An order from the website that can go as it is: what is worn with it.
  const sitePieces = order && !desk && order.pieces.every((piece) => piece.status === "ready" || piece.status === "check") ? order.pieces : [];
  const suggestion = handoffRequested || order || took || heard || videoPieces || goneReply
    ? (instead ?? offerWith(sitePieces.map(({ product, size }) => ({ product, sizes: size ? [size] : [] }))))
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
        picked: newCards.length === 1 && askedFor.has(newCards[0]!.id),
        comesIn,
        now,
      });
  if (suggestion) {
    // Right after the cards (or "sold out" for an order): the closing question ("koi pasand aya?") still comes last. What
    // goes with an order comes after the answer to what they asked with it.
    const lastCard = order && !instead ? actions.findLastIndex((candidate) => candidate.recipientChatId === message.chatId) : order || goneReply ? 0 : actions.findLastIndex((candidate) => composed.cardActionIds.includes(candidate.actionId));
    const list = order || goneReply ? undefined : actions[lastCard];
    if (list?.type === "text" && !suggestion.productIds.length) {
      // Only the way to the rest of the kind: the last line of the list.
      list.text = `${list.text}\n\n${suggestion.text}`;
    } else {
      const action = textAction(message.chatId, suggestion.text);
      actions.splice(lastCard + 1, 0, action);
      suggestionId = action.actionId;
    }
    run.diagnostics = { ...run.diagnostics, suggested: suggestion.productIds.map(label) };
  } else if (!composed.shownProductIds.length && !requestOpen && !desk?.open && !hasPhoto && !unopened && onlyGreets(words) && !rows.some((row) => row.direction === "outbound" && !(now.getTime() - Date.parse(row.occurredAt) >= NEW_TALK_AFTER_MS))) {
    // "Assalam o alaikum" opens the talk: below the answer, a first look at the shop.
    const items = shopWindow.slice(0, 3);
    const look = firstLook({ language, items, siteUrl: siteUrl && !composed.links.includes(catalogUrl(siteUrl)) ? siteUrl : undefined });
    if (look) {
      const action = textAction(message.chatId, look);
      actions.push(action);
      suggestionId = action.actionId;
      run.diagnostics = { ...run.diagnostics, suggested: items.map(({ id }) => label(id)) };
    }
  }

  // Asked for their size, they pick it from the shop's chart, below the question. Not when they named one already (that
  // is sold out, say), nor when the chart still stands in the chat, nor an adult's chart for a child.
  const ours = actions.flatMap((action) => (action.type === "text" && action.recipientChatId === message.chatId ? [action] : []));
  const question = ours.findLast(({ text: said }) => {
    const { words: asked, below: belowCards } = readCards(said);
    return asksSize([asked, belowCards]);
  });
  if (question) {
    const inQuestion = firstWith(
      () => order?.pieces.map(({ product }) => product) ?? [],
      () => sizeWanted,
      () => itemsOf(composed.shownProductIds),
      () => itemsOf(composed.namedProductIds),
      () => meansThese,
      () => search?.matches.map((hit) => hit.product) ?? [],
      () => inView,
    );
    const hasChart = (product: CatalogItem) => chartOf(product, sizeGuide) !== null;
    const piece = inQuestion.some((product) => isForKids(product) && !hasChart(product)) ? undefined : inQuestion.find(hasChart);
    const known = piece && (wantedSize(piece) || (usesChart(piece) && fit?.chest !== undefined));
    const toPickFrom = piece && !known && chartToPickFrom(piece, sizeGuide, language, [...rows.flatMap((row) => (row.direction === "outbound" ? [row.text ?? ""] : [])), ...ours.map(({ text: said }) => said)]);
    if (toPickFrom) question.text = `${question.text}\n\n${toPickFrom}`;
  }
  // Below an order; before the rest of an answer.
  const inStock = stocked.join("\n");
  const answersFirst = inQuestion.length > 0 || asksSizeOnly;
  const [firstWords, lastWords] = [ours[0], ours.at(-1)];
  if (!lastWords && inStock) add(inStock);
  if (firstWords && lastWords) {
    if (answersFirst) firstWords.text = [inStock, firstWords.text].filter(Boolean).join("\n\n");
    lastWords.text = [lastWords.text, answersFirst ? "" : inStock, measured.join("\n")].filter(Boolean).join("\n\n");
  }
  // Where the order stands that the team has to confirm: it was just handed over in words, or they asked for it along with
  // something else.
  const handedOver = !desk && !order && alertDue && !wantsHuman && wishes.length > 0 && !asksSizeOnly;
  if (wishOf) add(wishPassedOn(request!, wishOf, language, status));
  else if (stateAgain) add(stateAgain);
  // A screenshot of the piece's page, most likely: nothing is left to press there.
  else if (handedOver || (requestOpen && (hasPhoto ? !text && !handoffRequested : onlyChest && alertDue))) add(requestInShort(language, status));

  // The order comes last, as it is what they do next: where the parcel goes, then the payment.
  const deskReplies = fromDesk();
  const beforeOrder = actions.length;
  for (const said of deskReplies.flatMap(({ messages }) => messages)) add(ours.length ? withoutOpener(said) : said);
  // One that still waits for something is brought up again below the answer to anything else.
  const speaksOfIt = desk?.numbers.some((number) => ours.some(({ text: said }) => said.includes(`#${number}`)));
  // Their question may have to wait for the team till morning: the order needn't.
  const teamAnswersLater = !wantsHuman && !unopened && (shopUnknown || asksPiece || ONLY_A_QUESTION.test(handoff.reason));
  const reminder = desk && !deskReplies.length && !order && (!handoffRequested || teamAnswersLater) && !question && !speaksOfIt ? desk.reminder() : null;
  if (reminder) add(reminder);
  const ofOrder = new Set(actions.slice(beforeOrder).map(({ actionId }) => actionId));
  if (deskReplies.length) await desk!.sent();
  actions.push(...(await alertsOf(deskReplies)));
  if (deskReplies.length && run.outcome !== "handoff") run.outcome = deskReplies.at(-1)!.outcome;

  // Lead capture and memory. Never block the reply on these.
  await repository
    .saveCustomerDetails(message.chatId, {
      name: toldAtDesk().name ?? agentResult?.customer.name ?? rejected?.customer.name ?? undefined,
      location: toldAtDesk().location ?? agentResult?.customer.city ?? rejected?.customer.city ?? undefined,
      // Theirs, as far as they showed it; the first reply's until then. The page writes an order in English, whatever
      // the customer speaks.
      language: ownLanguage ?? (namesLanguage || (!chatLanguage && !order) ? language : undefined),
    })
    .catch(() => undefined);
  // The product now under discussion: the one the customer named by its code, else the first card sent, else the one they
  // picked from our cards or replied to.
  const remembered = took?.productIds.at(-1) ?? coded[0]?.id ?? composed.shownProductIds[0] ?? (placed.length === 1 ? placed[0]!.id : quoted[0]?.id);
  if (remembered && remembered !== conversation.activeProductId) await repository.rememberProduct(conversation.id, remembered).catch(() => undefined);
  run.candidateProductIds = composed.shownProductIds.length ? composed.shownProductIds : (took?.productIds ?? []);
  refreshSummary();

  return finish(capActions(actions, message.chatId, suggestionId, ofOrder));
}
