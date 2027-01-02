import type { Language } from "@huzaifa/contracts";
import { z } from "zod";
import { GeminiError, generateGeminiJson, type GeminiAttempt, type GeminiPart, type GeminiTurn } from "../ai/gemini";
import { isUnknownSize } from "../catalog/admin/validation";
import { browseCatalog, isInStock, searchCatalog, type CatalogItem, type SearchOptions } from "../catalog/search";
import { productLabel, type StyleIndex } from "../catalog/styles";
import { claimsAny, gapLine, gapsAmongKinds, gapsOf, honest, untold, wishLabel, type Wish } from "../catalog/wishes";
import { namedAt, nameWords, productsIn } from "../catalog/words";
import { amountsIn, composeReply, promisesCards, publishedLinks, refFor, withoutOrderLinks, withoutPromises, type ComposeInput, type ComposeResult, type ProductRefs } from "./compose";
import { clearLanguage, hasRomanUrdu } from "./fallback";
import { asksSize } from "./fit";
import { asksForPhoto, promisesPhoto, saysOn, withholdsPrice } from "./follow-ups";
import { claimsOrderPlaced, promisesAccount } from "./order-claims";
import { ABOUT_PICTURE, differentPieces, namedInPicture, pictureReason, saysHasNot, unsureReply, withoutSizeQuestion, type SeenPicture } from "./pictures";
import { asksWhich, WHICH } from "./places";
import { agentResponseSchema, buildSystemInstruction, describeFilters, LANGUAGE_NAMES, pictureResponseSchema, productLine, videoResponseSchema } from "./prompt";
import { offersCash, type ShopSettings } from "../shop/settings";
import { ASKS_SIZE_REASON, asksOnlyStock, leavesStockOpen, withoutStockCheck, withoutTeam } from "./stock";

export type InboundImage = { base64: string; mimeType: string };

const ToolCallSchema = z.object({
  name: z.enum(["search_products", "get_product", "browse_catalog"]),
  category: z.string().catch(""),
  color: z.string().catch(""),
  size: z.string().catch(""),
  max_price: z.number().catch(0),
  text: z.string().catch(""),
  product_id: z.string().catch(""),
});
type ToolCall = z.infer<typeof ToolCallSchema>;

const AgentOutputSchema = z.object({
  language: z.enum(["en", "ur", "roman_ur"]).catch("en"),
  tool_calls: z.array(z.unknown()).catch([]),
  messages: z.array(z.string()).catch([]),
  show_products: z.array(z.string()).catch([]),
  handoff: z.object({ requested: z.boolean().catch(false), reason: z.string().catch("") }).catch({ requested: false, reason: "" }),
  customer: z.object({ name: z.string().catch(""), city: z.string().catch("") }).catch({ name: "", city: "" }),
  picture: z.object({ shows: z.string().catch(""), pieces: z.array(z.string()).catch([]), text: z.string().catch("") }).catch({ shows: "", pieces: [], text: "" }),
});

export type AgentInput = {
  apiKey: string | readonly string[];
  baseUrl?: string;
  // Writer models, preferred first; later ones are fallbacks when earlier ones are slow or overloaded.
  models: readonly string[];
  shop: ShopSettings;
  contextText: string;
  image?: InboundImage | null;
  // Shop photos of the products that look like the customer's photo, labelled with their refs so the model can
  // compare them by eye.
  referencePhotos?: readonly { ref: string; image: InboundImage }[];
  catalog: readonly CatalogItem[];
  // Shared with the context builder so the refs the model saw ("P1") resolve to the same products.
  refs: ProductRefs;
  products: Map<string, CatalogItem>;
  chatId: string;
  publicUrl: (storagePath: string) => string;
  budgetMs?: number;
  // Meaning-based search for the search_products tool when keywords find nothing.
  semanticSearch?: (text: string) => Promise<CatalogItem[]>;
  // Products whose card went out in the last replies, and what the customer just wrote: a card is only sent
  // again when they ask for it (compose.ts), and an order number they wrote may be repeated.
  recentCards?: ReadonlySet<string>;
  customerText?: string;
  // The catalog website's address (no trailing slash): the model may then link it with {{order}} and {{catalog}} tags,
  // and cards end with the way to order. Without it nothing links anywhere.
  siteUrl?: string;
  // The size this customer takes in a piece, picked already where a link opens it (compose.ts).
  sizeFor?: ComposeInput["sizeFor"];
  // "The team will confirm your order in this chat", when the model hands an order over but only links the website.
  orderHandoff?: (language: Language) => string;
  // The system takes orders itself, right below the reply (orders/desk.ts), and the numbers of theirs, with the tracking
  // IDs the team wrote, which the reply may name.
  takesOrders?: boolean;
  orderNumbers?: readonly string[];
  // The number of an order that the team has confirmed or sent already: the reply may say so (order-claims.ts).
  settledOrder?: string;
  // Colours of one design (catalog/styles.ts): one card per design, and the other colours named.
  styles?: StyleIndex;
  // The customer asks to see the cards already sent again (compose.ts asksToSeeAgain).
  resend?: boolean;
  // Products the customer named by their code: their cards go even if just sent (compose.ts).
  requested?: ReadonlySet<string>;
  // Products the customer asked for themselves (code, name, their photo, the piece under discussion): the only ones
  // whose card may go while sold out (compose.ts).
  askedFor?: ReadonlySet<string>;
  // True when this handoff is an order for an upper whose size the customer hasn't given (fit.ts): it is asked first.
  needsSizeFirst?: (reason: string) => boolean;
  // Or for a piece that is recorded without the size they want: they hear which sizes it has first.
  lacksSize?: (reason: string) => { ref: string; size: string } | undefined;
  // The one piece they want to order, with the size they already gave for it: that is never asked again.
  knownSize?: { ref: string; name: string; size: string };
  // The language they write in, when that's certain: a reply in another one is rewritten once.
  replyIn?: Language;
  // The handoff's reason names several pieces, though nothing the customer wrote says they want more than one; or, in
  // words, one name that several pieces have.
  needsChoiceFirst?: (reason: string) => boolean | string;
  // What they ask that nothing in the data answers ("the fabric or quality"): only the team may answer it, a reply that
  // does so itself isn't sent. `promise`: what the reply says instead, when it isn't that the team will tell them.
  askTeam?: { about: string; promise?: string; answered: (said: string) => boolean };
  // They sent a picture and named no piece. Unless one of `referencePhotos` or the words in it tell which piece it is, the
  // team is asked (`asked`: it was already), and the reply says so. `wordless`: they wrote nothing with it; `buys`: that
  // they want to order it. `picked`: no picture this time, but the piece they picked from their video.
  picture?: { asked: boolean; wordless: boolean; buys: boolean; picked?: string; teamLine: (language: Language) => string };
  // `image` shows moments of a video they sent.
  fromVideo?: boolean;
  // The pieces whose price they ask: the price comes with the piece, which goes along even when the model forgets it.
  priceOf?: readonly string[];
  // The pieces they named in full: their cards go out first, whatever else the model shows.
  named?: readonly string[];
  // What the search for their words found, for a reply that says "ye dekhein 👇" and shows nothing.
  found?: readonly string[];
  // The team has an order of theirs to confirm: there is nothing left to order it with, so no order link goes out.
  teamHasOrder?: boolean;
  // The pieces they want a picture of, when it's on their card: it goes along too, and the team has none to send.
  photoOf?: readonly string[];
  // Nothing they ask is for the team to answer: then the reply never leaves a price to it.
  pricesKnown?: boolean;
  // Whether a piece comes in the size they gave for its kind (a child's age): the tools' searches go by it.
  comesIn?: SearchOptions["comesIn"];
  // Who they want a piece for ("ladies", "kids"): never somebody else's.
  isFor?: { who: string; fits: (piece: CatalogItem) => boolean };
  // The colour they ask for, when it isn't recorded for the pieces that fit: neither a yes nor a no.
  colourToCheck?: string;
  // What they want it to be besides its kind, colour and size ("fleece", "collar wali", "Nike"): what the pieces it shows
  // don't have of that, or what isn't recorded, the reply says (catalog/wishes.ts).
  wishes?: readonly Wish[];
  severalKinds?: boolean;
  // The pieces their message is about, when that's certain: the card it replies to, "doosri wali", "3000 wali".
  means?: readonly CatalogItem[];
  // The one piece the chat is about.
  about?: CatalogItem;
  // The pieces an order handed over with this reason is surely for: the system says below the reply whether they are in
  // stock. `soldOut`: the same, when none of them is.
  bought?: (reason: string) => readonly CatalogItem[];
  soldOut?: (reason: string) => readonly CatalogItem[];
  onAttempt?: (attempt: GeminiAttempt) => void;
  fetchImpl?: typeof fetch;
};

export type AgentResult = {
  compose: ComposeResult;
  language: Language;
  handoff: { requested: boolean; reason: string };
  customer: { name?: string; city?: string };
  model: string;
  calls: number;
  toolCalls: string[];
  // What it saw in the customer's picture.
  picture?: SeenPicture;
  // The pieces in their video, when they didn't say which one they want: still to be asked (whichInVideo). `compose` then
  // has the card of the one that was recognised, or nothing.
  videoPieces?: string[];
  // Pieces whose stock the reply left to the team although the data has it. That is taken out, and code says it.
  leftOpen: readonly CatalogItem[];
  // Rule breaks still present after the rewrite (then stripped by the sanitizer).
  issues: string[];
  inputTokens: number;
  outputTokens: number;
};

const MAX_TOOL_ROUNDS = 2;
// "Wants to order: BDG Hoodie, size L".
// "L size team se confirm karna hoga" is about the size, not that the team was told.
const SIZE_TO_CHECK = /\bteam\s+se\s+(?:confirm|check)\s+kar(?:na|ni|wana)\b/giu;
const WANTS_TO_BUY = /\bwants?\s+to\s+(?:order|buy|purchase|confirm)\b/i;
const ORDER_WITH_SIZE = /\bwants?\s+to\s+(?:order|buy|purchase|confirm)\b[\s\S]*\bsize\b/i;
const MAX_CALLS = 4;

// Every draft broke the fact rules: nothing safe was left after dropping the bad sentences, or the reply kept saying
// an order went through. Carries what the model decided about the customer anyway (a buyer's or a complaint's
// handoff must still reach the owner).
export class AgentRejectedError extends Error {
  constructor(
    readonly issues: string[],
    readonly handoff: { requested: boolean; reason: string } = { requested: false, reason: "" },
    readonly customer: { name?: string; city?: string } = {},
    // The order can't go to the team yet: the rules ask for the size.
    readonly askSize = false,
    // Everything they want to order is sold out: the rules say so.
    readonly soldOut: readonly CatalogItem[] = [],
  ) {
    super(`Every draft broke the fact rules: ${issues.join("; ")}`);
    this.name = "AgentRejectedError";
  }
}

async function runTool(call: ToolCall, input: AgentInput): Promise<string> {
  const { styles } = input;
  const colours = (product: CatalogItem) => styles?.otherColours(product) ?? [];
  const line = (product: CatalogItem, hit?: Parameters<typeof productLine>[2]) => productLine(refFor(input.refs, product), product, hit, colours(product));
  // One colour per design, like the turn's own search (the others are named on each line).
  const options: SearchOptions = { styleOf: styles?.styleOf, comesIn: input.comesIn };
  if (call.name === "get_product") {
    const product = input.refs.byRef.get(call.product_id.trim().toUpperCase());
    if (!product) return `get_product(${call.product_id}): no such product ref.`;
    const sizes = product.variants.map((variant) => (isUnknownSize(variant.size) ? (variant.stockQty > 0 ? "in stock, but not recorded in which sizes" : "sold out") : `${variant.size}: ${variant.stockQty > 0 ? "available" : "sold out"}`)).join(", ") || "no sizes listed";
    return `get_product(${call.product_id}):\n${productLine(call.product_id.toUpperCase(), product, undefined, colours(product))}\nDescription: ${product.description || "-"}\nFabric: ${product.material || "-"}\nShop says: ${product.facts?.join("; ") || "-"}\nTags: ${[...product.styleTags, ...product.aliases].join(", ") || "-"}\nSizes: ${sizes}`;
  }
  if (call.name === "browse_catalog") {
    const overview = browseCatalog(input.catalog, call.category || undefined, 6, options);
    const list = call.category ? overview.inCategory : overview.top;
    const lines = list.map((product) => line(product));
    return `browse_catalog(${call.category || "all"}): ${overview.totalProducts} items in stock; categories: ${overview.categories.map((entry) => `${entry.name} (${entry.count})`).join(", ") || "none"}\n${lines.join("\n") || "No items."}`;
  }
  const result = searchCatalog(
    input.catalog,
    { category: call.category || undefined, color: call.color || undefined, size: call.size || undefined, maxPrice: call.max_price || undefined, text: call.text || undefined },
    5,
    options,
  );
  const matches = result.matches.map((hit) => line(hit.product, hit));
  const alternatives = result.alternatives.map((hit) => line(hit.product, hit));
  // Words the vocabulary doesn't know ("frock", "pishwas"): look for items with that meaning.
  let similar: string[] = [];
  if (!result.matches.length && call.text.trim() && input.semanticSearch) {
    const seen = new Set(result.alternatives.map((hit) => hit.product.id));
    const found = await input.semanticSearch(call.text).catch(() => []);
    similar = found
      .filter((product) => !seen.has(product.id))
      .slice(0, 3)
      .map((product) => line(product));
  }
  return `search_products(${describeFilters(result)}):\nMatches:\n${matches.join("\n") || "none"}${alternatives.length ? `\nClosest alternatives:\n${alternatives.join("\n")}` : ""}${
    similar.length ? `\nSimilar in meaning (guesses — check they fit):\n${similar.join("\n")}` : ""
  }`;
}

// The pieces a reply is about: those the team is called in for, else those it names or shows, else those of the chat.
function spokenOf(output: Pick<z.infer<typeof AgentOutputSchema>, "messages" | "show_products" | "handoff">, input: AgentInput): readonly CatalogItem[] {
  const said = output.messages.join("\n");
  const byRef = (refs: readonly string[]) => [...new Set(refs.flatMap((ref) => input.refs.byRef.get(ref.trim().toUpperCase()) ?? []))];
  const named = (text: string) => productsIn(text, input.refs.byRef.values());
  const sources = [() => named(output.handoff.reason), () => byRef([...said.matchAll(/\{\{\w+:(\w+)/g)].map(([, ref]) => ref!)), () => named(said), () => byRef(output.show_products), () => input.means ?? [], () => (input.about ? [input.about] : [])];
  for (const source of sources) {
    const pieces = source();
    if (pieces.length) return pieces;
  }
  return [];
}

// "order #1024", "order no. 1024", "#1024", "آرڈر نمبر 1024": a number the customer means as an order's.
const NAMED_ORDER = /(?:#|\border\s*(?:no\.?|number|nambar|num)?\s*[:#]?|آرڈر\s*(?:نمبر)?\s*#?)\s*(\d{3,7})(?!\d)/giu;

// Order numbers the customer wrote in their message. The bot can't look orders up, but its reply may repeat the
// number while saying the team will check that order.
function namedOrderNumbers(text: string): string[] {
  const ascii = text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  return [...ascii.matchAll(NAMED_ORDER)].map((match) => match[1]!);
}

export const policyAmountsOf = (shop: ShopSettings) =>
  amountsIn([shop.delivery, shop.payment, shop.returns, shop.otherFaq, String(shop.deliveryFeePkr ?? ""), String(shop.freeDeliveryFromPkr ?? ""), String((offersCash(shop) && shop.codUpToPkr) || "")].join(" "));
export const shopLinks = (shop: ShopSettings) => publishedLinks([shop.about, shop.address, shop.delivery, shop.payment, shop.returns, shop.otherFaq].join(" "));

// The tags of a reply, written into a reason: "{{product:P1}}, size {{size:P1:L}}", or a name inside one.
const withoutTags = (reason: string) =>
  reason.replace(/\{\{\s*\w+\s*:\s*([^{}]*?)\s*\}\}/g, (_tag, inside: string) => {
    const [piece = "", size] = inside.split(/\s*:\s*/);
    if (!size) return piece;
    return reason.split(piece).length > 2 ? `size ${size}` : `${piece}, size ${size}`;
  });

// The team reads names, not the labels of the data: "BDG Hoodie (P2), size L" and "P2, size L" are both "BDG Hoodie, size L".
function withoutRefs(reason: string, refs: ProductRefs): string {
  const said = nameWords(reason);
  return reason
    .replace(/\s*[([]?\bP\d+\b[)\]]?/g, (found) => {
      const product = refs.byRef.get(found.match(/P\d+/)![0]);
      if (!product) return found;
      return namedAt(said, nameWords(product.name)) >= 0 ? "" : ` ${productLabel(product)}`;
    })
    .trim();
}

export async function runAgent(input: AgentInput): Promise<AgentResult> {
  const started = Date.now();
  const deadline = started + (input.budgetMs ?? 30_000);
  const [model, ...fallbackModels] = input.models;
  if (!model) throw new GeminiError("No Gemini model configured", "http", 404);
  const systemInstruction = buildSystemInstruction(input.shop, { siteUrl: input.siteUrl, takesOrders: input.takesOrders });
  const { shop } = input;
  // A link the shop wrote in its own Shop info (its Instagram page, say) may be quoted; the model types no other.
  const allowedLinks = shopLinks(shop);
  // Money the shop published (delivery charge, free-delivery threshold, advance…) may be quoted in policy
  // sentences; numbers from its address or "about" text only as what they are (a plot number, a year).
  const policyAmounts = policyAmountsOf(shop);
  // Numbers that may be read back as what they are, never as money: the shop's own address and "about" numbers, and
  // order numbers the customer just wrote.
  const readBackNumbers = amountsIn(`${shop.about} ${shop.address} ${[...namedOrderNumbers(input.customerText ?? ""), ...(input.orderNumbers ?? [])].join(" ")}`);
  const firstParts: GeminiPart[] = [{ text: input.contextText }];
  const photo = (image: InboundImage): GeminiPart => ({ inline_data: { mime_type: image.mimeType, data: image.base64 } });
  if (input.image) {
    const references = input.referencePhotos ?? [];
    // Labelled, so the customer's photo can't be mistaken for one of the shop's.
    if (references.length) firstParts.push({ text: input.fromVideo ? "Moments of the customer's video:" : "Customer's photo:" });
    firstParts.push(photo(input.image));
    for (const reference of references) firstParts.push({ text: `Shop photo of [${reference.ref}]:` }, photo(reference.image));
  }
  const contents: GeminiTurn[] = [{ role: "user", parts: firstParts }];

  let calls = 0;
  let toolRounds = 0;
  let repaired = false;
  let sizeFirst = false;
  // The order that named several pieces: still handed over when the rewrite neither does nor asks which one.
  let unclear: AgentResult["handoff"] | undefined;
  let picture: SeenPicture | undefined;
  let videoPieces: string[] | undefined;
  let usedModel = model;
  let inputTokens = 0;
  let outputTokens = 0;
  const toolLog: string[] = [];

  while (calls < MAX_CALLS) {
    const remaining = deadline - Date.now();
    if (remaining < 2_500) break;
    const result = await generateGeminiJson({
      apiKey: input.apiKey,
      baseUrl: input.baseUrl,
      model,
      fallbackModels,
      systemInstruction,
      contents,
      responseJsonSchema: !input.picture || input.picture.picked ? agentResponseSchema : input.fromVideo ? videoResponseSchema : pictureResponseSchema,
      // Room for long Urdu replies: a cut-off JSON reply is a wasted call.
      maxOutputTokens: 1_400,
      temperature: 0.5,
      thinkingLevel: "low",
      timeoutMs: Math.min(15_000, remaining),
      budgetMs: remaining,
      // The stronger models get 9 s between them, on Gemini and on OpenAI-compatible gateways alike; then the last
      // (lite) model answers, so an overload costs seconds, not tens. With 12 s, two in three were timeouts all the
      // same; under 8 s a slow model isn't taken for an overloaded one (ai/gemini.ts) and holds up every message.
      // A second call of the same turn (after a search, or to correct a reply) gets what's left of 13 s, at least 4 s.
      lastResortAfterMs: calls ? Math.min(9_000, Math.max(4_000, 13_000 - (Date.now() - started))) : 9_000,
      onAttempt: input.onAttempt,
      fetchImpl: input.fetchImpl,
    });
    calls += 1;
    usedModel = result.model;
    inputTokens += result.inputTokens ?? 0;
    outputTokens += result.outputTokens ?? 0;
    const output = AgentOutputSchema.parse(result.json);
    // Said once, before a search: the reply after it may leave it empty.
    const pieces = differentPieces(output.picture.pieces);
    const shows = output.picture.shows.trim() || pieces.join("; ");
    if (shows || output.picture.text.trim()) picture = { shows, text: output.picture.text, pieces };
    contents.push({ role: "model", parts: [{ text: JSON.stringify(result.json) }] });

    const toolCalls = output.tool_calls.map((call) => ToolCallSchema.safeParse(call)).filter((parsed) => parsed.success).map((parsed) => parsed.data);
    const hasReply = output.messages.some((message) => message.trim()) || output.show_products.length > 0;
    // A reply plus tool calls means the model already answered: take the answer, skip the extra round trip.
    if (toolCalls.length && !hasReply && toolRounds < MAX_TOOL_ROUNDS && deadline - Date.now() > 6_000) {
      toolRounds += 1;
      const results = await Promise.all(
        toolCalls.slice(0, 3).map((call) => {
          toolLog.push(call.name);
          return runTool(call, input);
        }),
      );
      const last = toolRounds >= MAX_TOOL_ROUNDS;
      contents.push({
        role: "user",
        parts: [{ text: `TOOL RESULTS\n${results.join("\n\n")}\n\n${last ? "No more tools are available. Write your reply to the customer now." : "Now write your reply to the customer, or call a tool again only if you truly need to."}` }],
      });
      continue;
    }

    if (!hasReply) {
      contents.push({ role: "user", parts: [{ text: "Tools are no longer available. Write your reply to the customer now (messages must not be empty)." }] });
      continue;
    }

    // The language it really wrote in, which the cards follow: its own label is wrong now and then.
    const spoken = output.messages.join(" ").replace(/\{\{[^}]*\}\}|\bhttps?:\/\/\S+/g, " ");
    const wroteIn = clearLanguage(spoken);
    const language = wroteIn ?? input.replyIn ?? output.language;
    const { requested, reason: calledFor } = output.handoff;
    const buysIt = requested && WANTS_TO_BUY.test(calledFor);
    let closest: string[] = [];
    // A complaint or another request for the team stays what it is.
    const seen = input.picture?.picked ? { shows: input.picture.picked, text: "", pieces: [] } : picture;
    if (input.picture && seen?.shows.trim() && (!requested || buysIt || ABOUT_PICTURE.test(calledFor))) {
      const { text } = seen;
      const isTheirs = (ref: string) => {
        const piece = input.refs.byRef.get(ref.trim().toUpperCase());
        return Boolean(piece && (input.referencePhotos?.some((photo) => refFor(input.refs, piece) === photo.ref) || namedInPicture(text, piece, input.catalog)));
      };
      const recognised = output.show_products.some(isTheirs) && !ABOUT_PICTURE.test(calledFor) && !saysHasNot(output.messages);
      videoPieces = input.picture.wordless && seen.pieces.length > 1 && !(recognised && asksWhich(output.messages.join(" "))) ? seen.pieces : undefined;
      if (videoPieces) {
        output.messages = recognised ? withoutSizeQuestion(output.messages) : [];
        if (!recognised) output.show_products = [];
      } else if (!recognised) {
        // Their cards go along with the words that point at them, also when one of them was just sent.
        closest = output.show_products.flatMap((ref) => input.refs.byRef.get(ref.trim().toUpperCase()) ?? []).filter(isInStock).map(({ id }) => id);
        output.messages = unsureReply(output.messages, { cards: output.show_products.length > 0, language, teamLine: input.picture.teamLine(language) });
      }
      if (!recognised) {
        output.handoff = input.picture.asked ? { requested: false, reason: "" } : { requested: true, reason: pictureReason(seen, buysIt || input.picture.buys, input.fromVideo || Boolean(input.picture.picked)) };
      }
    }
    // An order with its size goes to the team now: sending the customer to the website too would have them order twice.
    output.handoff.reason = withoutRefs(withoutTags(output.handoff.reason), input.refs).replace(/\bsize\b[\s,]+size\b/gi, "size");
    const canRewrite = !repaired && calls < MAX_CALLS && deadline - Date.now() > 5_000;
    const { requested: toTeam, reason } = output.handoff;
    const buys = toTeam && WANTS_TO_BUY.test(reason);
    const soldOut = buys || (toTeam && ASKS_SIZE_REASON.test(reason)) ? (input.soldOut?.(reason) ?? []) : [];
    // Whether a piece is in stock is never left to the team (stock.ts). Below an order the system says it; any other reply
    // is written once more, and when it still does, that is taken out.
    const onlyStock = toTeam && !buys && asksOnlyStock(reason, input.refs.byRef.values());
    // "Collar ka team check kar legi" is no word about stock.
    const leavesWish = input.wishes?.some((wish) => !untold(output.messages.join("\n"), [{ wish, state: "unsure" }]).length) ?? false;
    const stockOpen = !input.picture && !input.colourToCheck && !leavesWish && !input.askTeam && !/\b(?:colou?r|bulk|wholesale)\b/i.test(reason) && (onlyStock || leavesStockOpen(output.messages));
    const ofStock = !stockOpen || soldOut.length ? [] : buys ? (input.bought?.(reason) ?? []) : spokenOf(output, input);
    const cutsStock = ofStock.length > 0 && (buys || !canRewrite);
    if (cutsStock) {
      output.messages = withoutStockCheck(output.messages, toTeam && !onlyStock);
      if (onlyStock) {
        output.messages = withoutTeam(output.messages);
        output.handoff = { requested: false, reason: "" };
      }
    }
    // Nobody is called in before they picked their piece, so nothing is promised of the team either.
    if (unclear && !toTeam && !input.picture) {
      const asking = withoutTeam(output.messages);
      if (WHICH.test(asking.join(" "))) output.messages = asking;
    }
    const handsOver = output.handoff.requested && ORDER_WITH_SIZE.test(output.handoff.reason);
    const words = handsOver || input.teamHasOrder ? withoutOrderLinks(output.messages) : output.messages;
    const saysTeam = !(handsOver || (cutsStock && buys)) || /\bteam\b|ٹیم/iu.test(words.join(" ").replace(SIZE_TO_CHECK, " "));
    const messages = saysTeam || !input.orderHandoff ? words : [...words.filter((message) => message.length > 25), input.orderHandoff(language)];
    const cards = output.show_products.map((ref) => ref.trim().toUpperCase());
    const forgotten = [input.priceOf, input.photoOf].flatMap((refs) => (refs?.some((ref) => cards.includes(ref)) ? [] : (refs ?? [])));
    const chosen = [...(input.named ?? []), ...output.show_products, ...forgotten];
    const pointsAtNothing = !chosen.length && !toTeam && !input.picture && promisesCards(messages);
    const nothingToShow = pointsAtNothing && !input.found?.length;
    const draft = {
      language,
      messages: nothingToShow && !canRewrite ? messages.map(withoutPromises).filter(Boolean) : messages,
      showProducts: pointsAtNothing ? [...(input.found ?? [])] : chosen,
    };
    // The model takes no orders: a reply saying one went through would be false.
    const orderProblems = !claimsOrderPlaced(output.messages, input.settledOrder)
      ? []
      : input.takesOrders
        ? ["the system writes about their order itself, right below your message; never say that an order is noted, placed, booked, confirmed or paid"]
        : ["you can't take orders here; don't say an order is placed, booked or confirmed: the team confirms it with them in this chat"];
    if (input.takesOrders && promisesAccount(output.messages)) {
      orderProblems.push("you have no payment account to give, and nothing follows your message: the system sends it here with the total, once they've picked a piece and given their name and address; when they ask for it, tell them that");
    }
    // An order for an upper waits for the size; the rewrite must then really ask for it.
    const tooEarly = output.handoff.requested && Boolean(input.needsSizeFirst?.(output.handoff.reason));
    const sizeProblem = tooEarly || (sizeFirst && !asksSize(output.messages));
    sizeFirst ||= tooEarly;
    const lacks = output.handoff.requested ? input.lacksSize?.(output.handoff.reason) : undefined;
    const whichProblem = !unclear && output.handoff.requested && (input.needsChoiceFirst?.(output.handoff.reason) || undefined);
    if (whichProblem) unclear = output.handoff;
    const handoff = unclear && !output.handoff.requested && !WHICH.test(output.messages.join(" ")) ? unclear : output.handoff;
    const composeInput = {
      draft,
      chatId: input.chatId,
      refs: input.refs,
      products: input.products,
      publicUrl: input.publicUrl,
      allowedAmounts: policyAmounts,
      readBackNumbers,
      exampleChats: shop.exampleChats || undefined,
      recentCards: input.recentCards,
      customerText: input.customerText,
      siteUrl: input.siteUrl,
      sizeFor: input.sizeFor,
      allowedLinks,
      styles: input.styles,
      resend: input.resend,
      requested: closest.length ? new Set([...(input.requested ?? []), ...closest]) : input.requested,
      askedFor: input.askedFor,
      byModel: true,
    };
    const composed = composeReply(composeInput);
    const customer = { name: output.customer.name.trim() || undefined, city: output.customer.city.trim() || undefined };
    const finish = (compose: ComposeResult, issues: string[]): AgentResult => ({
      compose,
      language,
      handoff,
      customer,
      model: usedModel,
      calls,
      toolCalls: toolLog,
      picture,
      videoPieces,
      leftOpen: cutsStock && !buys ? ofStock : [],
      issues,
      inputTokens,
      outputTokens,
    });
    // Nothing of its reply is left before the question which piece of the video they want: that is asked by code.
    if (videoPieces && !composed.actions.length) return finish(composed, []);
    const issues = [...composed.issues, ...orderProblems.map((problem) => `order: ${problem}`)];
    if (nothingToShow) issues.push("cards: your words point at pieces (\"ye dekhein\", \"here are\") and show_products is empty: put the refs of the pieces you mean in it, or don't say so");
    if (sizeProblem) {
      issues.push(
        `size: you don't know their size for this ${input.takesOrders ? "piece" : "upper"} yet, so don't hand the order over (handoff.requested = false) or say the team will confirm it; ask which size they wear, or their chest in inches if they aren't sure (a child's age for kids' pieces${input.takesOrders ? ", the waist in inches for jeans and trousers" : ""})`,
      );
    }
    const asksKnown = Boolean(input.knownSize) && !output.handoff.requested && asksSize(output.messages);
    if (asksKnown) {
      const { ref, size } = input.knownSize!;
      issues.push(`size: they already told you they want ${ref} in size ${size}: don't ask for the size again; hand the order over now, with handoff.requested = true and reason "Wants to order: <item>, size ${size}"`);
    }
    // "Order note le li hai" shows no language clearly, but English it isn't.
    const inOther = wroteIn ?? (input.replyIn === "en" && hasRomanUrdu(spoken) ? "roman_ur" : undefined);
    if (input.replyIn && inOther && inOther !== input.replyIn) {
      issues.push(`language: they write in ${LANGUAGE_NAMES[input.replyIn]} and your reply is in ${LANGUAGE_NAMES[inOther]}: write every message in ${LANGUAGE_NAMES[input.replyIn]}`);
    }
    if (lacks) {
      issues.push(`size: ${lacks.ref} has no size ${lacks.size} in stock, so don't hand the order over (handoff.requested = false) or say the team will confirm it; say so and which sizes it has, with {{size:${lacks.ref}:${lacks.size}}} and {{sizes:${lacks.ref}}}, and ask which of those they want`);
    }
    if (soldOut.length) {
      issues.push(`stock: ${soldOut.map((piece) => refFor(input.refs, piece)).join(", ")} ${soldOut.length > 1 ? "are" : "is"} sold out, so don't hand the order over (handoff.requested = false) or say the team will confirm or check it; say that it's sold out and offer the closest pieces from the data`);
    }
    if (ofStock.length && !cutsStock) {
      issues.push(
        `stock: by the shop's till ${ofStock.map((piece) => `${refFor(input.refs, piece)} is ${isInStock(piece) ? "in stock" : "sold out"}`).join(", ")} right now: say so yourself, and never that the team checks it${onlyStock ? " (handoff.requested = false)" : ""}`,
      );
    }
    if (whichProblem) {
      const problem = typeof whichProblem === "string" ? whichProblem : "several pieces were shown or named and the customer hasn't said which one they want: ask which one they want, naming them";
      issues.push(`order: ${problem}. Don't hand it over yet (handoff.requested = false)`);
    }
    // Product names aside: "Zara Cotton Pants" says nothing on the fabric.
    const said = [...input.refs.byRef.values()].reduce((text, { name }) => text.replaceAll(name.trim(), " "), output.messages.join("\n"));
    const { askTeam } = input;
    const guessed = Boolean(askTeam && (!output.handoff.requested || askTeam.answered(said)));
    if (guessed) {
      issues.push(`team: they ask about ${askTeam!.about}, which nothing in the data says: don't describe, guess or deny it; only say ${askTeam!.promise ?? "the team will check and tell them in this chat"}, with handoff.requested = true and reason "Asks about ${askTeam!.about}: <item>"`);
    }
    const withPhoto = input.photoOf ?? (!askTeam && asksForPhoto(input.customerText ?? "") ? cards.filter((ref) => input.refs.byRef.get(ref)?.imagePaths.length) : []);
    const photoToTeam = withPhoto.length > 0 && ((output.handoff.requested && asksForPhoto(output.handoff.reason)) || promisesPhoto(said));
    if (photoToTeam) {
      issues.push(`photo: the card of ${withPhoto.join(", ")} has the picture they ask for: put it in show_products, say "here it is" in their language, and don't say that the team will send one (handoff.requested = false)`);
    }
    if (input.pricesKnown && withholdsPrice(said)) {
      issues.push("price: the price of every piece is in the data and stands on its card: put the piece they mean in show_products instead of leaving the price to the team");
    }
    const colourGuessed = Boolean(input.colourToCheck) && saysOn(said, [], input.colourToCheck) !== "left";
    if (colourGuessed) {
      issues.push(`colour: they ask for ${input.colourToCheck}, which isn't recorded for these pieces: say neither yes nor no; say the team will check which ones come in ${input.colourToCheck}`);
    }
    // With a card, whatever else the reply names or hands over counts: "hoodie aur Levi's jeans" may show just the hoodie.
    const spokenFor = composed.shownProductIds.length ? [...[...composed.shownProductIds, ...composed.namedProductIds].flatMap((id) => input.products.get(id) ?? []), ...productsIn(handoff.reason, input.refs.byRef.values())] : [];
    const shown = [...new Set(spokenFor)];
    const gaps = (input.severalKinds ? gapsAmongKinds : gapsOf)(shown, input.wishes ?? []);
    const silent = untold(said, gaps);
    const passedOff = silent.length > 0 || claimsAny(said, gaps);
    if (passedOff) {
      const about = silent.length ? silent : gaps;
      const asked = about.map(({ wish }) => wishLabel(wish, "en")).join(", ");
      issues.push(`wishes: they ask for ${asked}, and by the data the pieces you show don't have that, or it isn't recorded. Say so first, in a few words (like "${gapLine(about, shown, language)}"), then show them; never claim it`);
    }
    // Neither the reply nor what the team would hear may be about another piece than the one they mean.
    const isMeant = (piece: CatalogItem) => input.means!.some((meant) => meant.id === piece.id || meant.name.trim() === piece.name.trim());
    const inReply = [...[...composed.shownProductIds, ...composed.namedProductIds].flatMap((id) => input.products.get(id) ?? []), ...productsIn(output.messages.join("\n"), input.refs.byRef.values())];
    const offPoint = Boolean(input.means) && [inReply, productsIn(handoff.reason, input.refs.byRef.values())].some((named) => named.length > 0 && !named.some(isMeant));
    if (offPoint) {
      const meant = input.means!.map((piece) => `${refFor(input.refs, piece)} (${piece.name})`).join(" or ");
      issues.push(`piece: their message is about ${meant}: answer about that one, and name it in the handoff reason, not another`);
    }
    const strangers = [...input.refs.byRef].filter(([, piece]) => input.isFor && composed.shownProductIds.includes(piece.id) && !input.isFor.fits(piece)).map(([ref]) => ref);
    if (strangers.length) {
      issues.push(`who: they want a piece for ${input.isFor!.who}, and ${strangers.join(", ")} ${strangers.length > 1 ? "aren't" : "isn't"}: show only pieces the data has for ${input.isFor!.who}; when none is the kind they ask for, say so, never "yes"`);
    }
    if (issues.length === 0) return finish(composed, []);
    // A rewrite needs a call left; otherwise sanitize now rather than lose a usable reply.
    if (canRewrite) {
      repaired = true;
      contents.push({
        role: "user",
        parts: [
          {
            text: `Your reply was rejected: ${issues.join("; ")}. Rewrite it following the FACTS${orderProblems.length ? " and ORDERS" : ""} rules (tags for products and sizes, no typed prices, quantities or links, refs only from the data).`,
          },
        ],
      });
      continue;
    }
    // The sanitizer doesn't know order claims, so a reply that still makes one isn't sent: the rules answer instead,
    // and the model's handoff still reaches the team.
    if (sizeProblem) throw new AgentRejectedError(issues, undefined, customer, true);
    if (lacks) throw new AgentRejectedError(issues, undefined, customer);
    if (soldOut.length) throw new AgentRejectedError(issues, undefined, customer, false, soldOut);
    if (asksKnown) throw new AgentRejectedError(issues, { requested: true, reason: `Wants to order: ${input.knownSize!.name}, size ${input.knownSize!.size}` }, customer);
    if (guessed) throw new AgentRejectedError(issues, output.handoff.requested ? output.handoff : { requested: true, reason: `Asks about ${askTeam!.about}` }, customer);
    // Not with the wrong piece's name in it: the rules know which one it is. Nor with a photo from the team: they send it.
    if (offPoint || photoToTeam) throw new AgentRejectedError(issues, undefined, customer);
    if (colourGuessed || strangers.length) throw new AgentRejectedError(issues, output.handoff, customer);
    if (orderProblems.length) throw new AgentRejectedError(issues, output.handoff, customer);
    // Out of rewrites: keep what's safe and drop invented facts, and say what it still passes over.
    const sanitized = composeReply(passedOff ? { ...composeInput, draft: { ...draft, messages: honest(draft.messages, gaps, shown, language) } } : composeInput, { sanitize: true });
    if (sanitized.actions.length === 0) throw new AgentRejectedError(issues, output.handoff, customer);
    return finish(sanitized, issues);
  }
  throw new GeminiError("Agent could not produce a reply in time", "timeout");
}
