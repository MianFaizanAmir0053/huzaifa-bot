import type { InboundMessage, Language, OutboundAction } from "@huzaifa/contracts";
import type { AgentRunRecord, BrainRepository } from "../catalog/repository";
import type { CatalogItem } from "../catalog/search";
import { holdsOf, withoutHeld } from "../orders/holds";
import type { MemoryOrderStore } from "../orders/test-store";
import { DEFAULT_SHOP_SETTINGS, type ShopSettings } from "../shop/settings";
import { readUnanswered } from "../unanswered/record";
import type { StoredMessage } from "./memory";
import { processInboundMessage } from "./orchestrator";

// A small shop and a chat with it, for tests: what the bot says and what the team hears after one more message.

export const GUIDE = `Shirts, t-shirts, hoodies and jackets (body measurements)
XS: chest 32-34 in (81-86 cm), waist 26-28 in (66-71 cm), sleeve 31-32 in
S: chest 35-37 in (89-94 cm), waist 28-31 in (71-79 cm), sleeve 32-33 in
M: chest 38-40 in (96.5-101.5 cm), waist 32-34 in (81-86 cm), sleeve 33-34 in
L: chest 41-43 in (104-109 cm), waist 35-37 in (89-94 cm), sleeve 34-35 in
XL: chest 44-46 in (112-117 cm), waist 38-40 in (96.5-101.5 cm), sleeve 35-36 in
XXL: chest 47-49 in (119-124.5 cm), waist 41-44 in (104-112 cm), sleeve 36-37 in`;

// Its chart as it goes out below a question for the size, and what L measures by it.
export const CHART = `Is chart se apna size chun lein (inches mein):
\`\`\`Size  Chest  Waist  Sleeve
XS    32-34  26-28  31-32
S     35-37  28-31  32-33
M     38-40  32-34  33-34
L     41-43  35-37  34-35
XL    44-46  38-40  35-36
XXL   47-49  41-44  36-37\`\`\`
Recommended: apna exact chest bhi inches mein likh dein, jaise "L, chest 42".`;
// For someone who ordered without seeing it.
export const CHEST_INVITE = "Recommended: apna exact chest bhi inches mein bata dein, team usi hisaab se fitting dekh legi.";
export const L_MEASURES = "chest 41-43 in, waist 35-37 in, sleeve 34-35 in";

export const item = (id: string, name: string, category: string, sizes: string[]): CatalogItem => ({
  id, sku: id.slice(0, 5).toUpperCase(), name, category, description: "", color: null, material: null, styleTags: [], aliases: [], pricePkr: 2500,
  createdAt: "2026-12-01T00:00:00Z", variants: sizes.map((size) => ({ size, normalizedSize: size.toUpperCase(), stockQty: 3 })), imagePaths: [], aiText: "",
});
export const hoodie = item("11111111-1111-4111-8111-111111111111", "BDG Hoodie", "hoodie", ["S", "M", "L", "XL"]);
export const kidsTee = item("22222222-2222-4222-8222-222222222222", "Kids Off White T Shirt", "t-shirt", ["8Y", "10-12Y", "14Y"]);
export const plainHoodie = item("44444444-4444-4444-8444-444444444444", "Zara Hoodie", "hoodie", ["Ask us"]);
export const girlSweater = item("55555555-5555-4555-8555-555555555555", "Girl Sweater", "sweater", ["Ask us"]);
export const jeans = item("33333333-3333-4333-8333-333333333333", "Levi's 511 Black Jeans", "jeans", ["30", "32", "34"]);

let sequence = 0;
export const said = (text: string): StoredMessage => ({ id: `m${++sequence}`, direction: "inbound", source: "customer", contentType: "text", text, mediaPath: null, occurredAt: "" });
export const bot = (text: string): StoredMessage => ({ ...said(text), direction: "outbound", source: "agent", deliveryState: "sent" });
export const card = (product: CatalogItem): StoredMessage => ({ ...bot(`*${product.name}*\nQeemat: Rs 2,500\nSizes: S, M, L, XL`), contentType: "image", mediaPath: `products/${product.id}/a.jpg` });
export const ASK = "Aap kaunsa size pehente hain? Pata na ho to apna chest inches mein bata dein.";

const SUPPORT = "923000000000@c.us";
const CUSTOMER = "920000000001@c.us";
const shop = { ...DEFAULT_SHOP_SETTINGS, storefront: { ...DEFAULT_SHOP_SETTINGS.storefront, sizeGuide: GUIDE } };
export const reply = (payload: Record<string, unknown>) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ language: "roman_ur", tool_calls: [], messages: [], show_products: [], handoff: { requested: false, reason: "" }, customer: { name: "", city: "" }, ...payload }) }] }, finishReason: "STOP" }] }), { status: 200 });
export const order = (item: string) => reply({ messages: ["Ji zaroor! Team isi chat mein aap se order confirm karegi."], handoff: { requested: true, reason: `Wants to order: ${item}` } });

// `request`: what the team was called for already. `more`: how the message came, when it wasn't just typed, and whose it is;
// what the shop filled in, and where the bot keeps the orders it takes itself. `paused`: the owner has the chat;
// `ownerWrites`: they type in it while the bot prepares its reply; `tooFast`: the customer wrote more than it answers.
// `tillAt`: when the shop's till last reported its stock, or why nobody can tell.
type Around = { paused?: boolean; ownerWrites?: boolean; tooFast?: boolean };
// `teamStays`: nobody of the team has answered yet when the next message comes, as in the shop where the bot takes no orders.
type More = Around & { teamStays?: boolean; message?: Partial<InboundMessage>; usuallyWrites?: Language; firstContact?: boolean; shop?: Partial<ShopSettings>; orders?: MemoryOrderStore; activeProductId?: string; tillAt?: string | Error };
export async function turn(text: string, history: StoredMessage[], answers?: Response[], guide = true, catalog = [hoodie, kidsTee, jeans], siteUrl?: string, quoted?: string[], request?: string, more: More = {}) {
  const bodies: string[] = [];
  const handoffs: string[] = [];
  let diagnostics: Record<string, unknown> = {};
  let { activeProductId } = more;
  const now = new Date("2026-09-28T16:00:00Z");
  const holds = holdsOf([...(more.orders?.others ?? []), ...(more.orders?.orders ?? [])], now);
  const repository = {
    ingestInbound: async () => ({ duplicate: false, conversation: { id: "c", state: more.paused ? "human_active" : request ? "handoff_requested" : "bot_active", activeProductId: activeProductId ?? null, summary: null }, contact: more.usuallyWrites ? { preferredLanguage: more.usuallyWrites } : null, inboundMessageId: "now", firstContact: more.firstContact ?? false, recentInboundCount: more.tooFast ? 9 : 1 }),
    loadRecentMessages: async () => history, loadCatalog: async () => catalog.map((product) => ({ ...product, variants: withoutHeld(product.id, product.variants, holds) })), matchProducts: async () => [], matchProductImages: async () => [],
    saveActions: async () => {}, beginHandoff: async (_id: string, reason: string) => void handoffs.push(reason), markHandoffPending: async () => {}, rememberProduct: async (_id: string, productId: string) => void (activeProductId = productId), saveCustomerDetails: async () => {}, saveSummary: async () => {}, recordAgentRun: async (run: AgentRunRecord) => void (diagnostics = run.diagnostics ?? {}),
    ownerRepliedSince: async () => more.ownerWrites ?? false, stockHeardAt: async () => (more.tillAt instanceof Error ? Promise.reject(more.tillAt) : (more.tillAt ?? null)), openHandoff: async () => (request ? { requestedAt: new Date().toISOString(), notificationError: null, reason: request } : null), replayPendingActions: async () => [],
  } as unknown as BrainRepository;
  const message: InboundMessage = { eventId: "e", messageId: "m", chatId: CUSTOMER, occurredAt: "2026-09-28T16:00:00.000Z", type: "text", text, quoted, ...more.message };
  const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
    bodies.push(String(init?.body));
    return answers!.shift()!;
  }) as typeof fetch;
  const { actions } = await processInboundMessage(message, { repository, supportChatId: SUPPORT, siteUrl, shop: { ...(guide ? shop : DEFAULT_SHOP_SETTINGS), ...more.shop }, orders: more.orders, now: () => now, loadImage: async () => ({ base64: "AAAA", mimeType: "image/jpeg" }), ...(answers ? { agent: { apiKey: ["k".repeat(30)], models: ["writer"], budgetMs: 20_000, fetchImpl } } : {}) });
  const text_ = (list: OutboundAction[]) => list.map((action) => (action.type === "text" ? action.text : (action.caption ?? ""))).join("\n");
  const replies = actions.filter((action) => action.recipientChatId === CUSTOMER);
  // As the chat keeps them.
  const sent = replies.map((action): StoredMessage => (action.type === "text" ? bot(action.text) : { ...bot(action.caption ?? ""), contentType: "image", mediaPath: action.objectPath }));
  return { said: text_(replies), alert: text_(actions.filter((action) => action.recipientChatId === SUPPORT)), bodies, sent, handoffs, activeProductId, unanswered: readUnanswered(diagnostics.unanswered) };
}

// A picture of theirs, as one message of a chat.
export const PICTURE: Partial<InboundMessage> = { type: "image", media: { objectPath: "chats/c/picture.jpg", mimeType: "image/jpeg", sizeBytes: 4 } };

// A whole chat, by the rules unless a message comes with the AI's answers: each message comes after our replies to the ones
// before it. Where the bot takes orders, the team stays called in once it was. `owner`: what the owner types in the chat;
// `lost`: our reply to it never reached them.
export type Said = string | (Partial<InboundMessage> & Around & { answers?: Response[]; lost?: boolean }) | { owner: string };
export async function chat(messages: readonly Said[], catalog: CatalogItem[], siteUrl?: string, more: More = {}) {
  const history: StoredMessage[] = [];
  const replies = [];
  let request: string | undefined;
  let { activeProductId } = more;
  for (const one of messages) {
    if (typeof one === "object" && "owner" in one) {
      history.push({ ...bot(one.owner), source: "human", occurredAt: "2026-09-28T16:00:01.000Z" });
      continue;
    }
    const { answers, text = "", paused, ownerWrites, tooFast, lost, ...message } = typeof one === "string" ? { text: one } : one;
    const answer = await turn(text, [...history], answers, true, catalog, siteUrl, undefined, request, { ...more, paused, ownerWrites, tooFast, activeProductId, message: { ...more.message, ...message } });
    ({ activeProductId } = answer);
    history.push({ ...said(text), occurredAt: message.occurredAt ?? "2026-09-28T16:00:00.000Z", ...(message.media ? { contentType: "image", mediaPath: message.media.objectPath } : {}) }, ...answer.sent.map((row) => (lost ? { ...row, deliveryState: "failed" as const } : row)));
    if (more.orders || more.teamStays) request = answer.handoffs.at(-1) ?? request;
    replies.push(answer);
  }
  return replies;
}
