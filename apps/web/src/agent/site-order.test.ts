import type { InboundMessage, Language, OutboundAction } from "@huzaifa/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetModelHealth } from "../ai/gemini";
import type { BrainRepository, ConversationState, CustomerDetails } from "../catalog/repository";
import type { CatalogItem } from "../catalog/search";
import { DEFAULT_SHOP_SETTINGS, shopStatus } from "../shop/settings";
import { productOrderText, type OrderSize } from "../storefront/chat";
import { choiceFor, sizePicker } from "../storefront/sizes";
import { productHref } from "../storefront/types";
import type { StoredMessage } from "./memory";
import { claimsOrderPlaced } from "./order-claims";
import { processInboundMessage } from "./orchestrator";
import { readSiteOrder, siteOrderReply } from "./site-order";

// An order from the website's button: the page writes it (storefront/chat.ts), the bot reads it back, answers the
// customer and tells the team, with or without the AI.

const GUIDE = `S: chest 35-37 in, waist 28-31 in, sleeve 32-33 in
M: chest 38-40 in, waist 32-34 in, sleeve 33-34 in
L: chest 41-43 in, waist 35-37 in, sleeve 34-35 in
XL: chest 44-46 in, waist 38-40 in, sleeve 35-36 in`;

const item = (digit: number, sku: string, name: string, category: string, sizes: Record<string, number>, over: Partial<CatalogItem> = {}): CatalogItem => ({
  id: `${digit}`.repeat(8) + "-1111-4111-8111-111111111111", sku, name, category, description: "", color: null, material: null, styleTags: [], aliases: [], pricePkr: 2500,
  createdAt: "2026-12-01T00:00:00Z", variants: Object.entries(sizes).map(([size, stockQty]) => ({ size, normalizedSize: size === "Ask us" ? "ASKUS" : size === "Free size" ? "FREE" : size.toUpperCase(), stockQty })), imagePaths: [], aiText: "", ...over,
});
const hoodie = item(1, "BDG01", "BDG Hoodie", "hoodie", { S: 4, M: 3, L: 5, XL: 0 });
const zara = item(2, "ZR-7", "Zara Hoodie", "hoodie", { "Ask us": 6 }, { color: "black", pricePkr: 3000 });
const jeans = item(3, "LE31", "Levi's 511 Jeans", "jeans", { "30": 0, "32": 4, "34": 3 }, { pricePkr: 4000 });
const cap = item(4, "CP01", "NY Cap", "cap", { "Free size": 9 }, { pricePkr: 900 });
const soldOut = item(5, "NK09", "Nike Hoodie", "hoodie", { M: 0, L: 0 });
const catalog = [hoodie, zara, jeans, cap, soldOut];

const site = "https://huzaifa.pk";
const SUPPORT = "923000000000@c.us";
const CUSTOMER = "920000000001@c.us";
const shop = { ...DEFAULT_SHOP_SETTINGS, delivery: "Delivery 3 se 4 din mein hoti hai.", storefront: { ...DEFAULT_SHOP_SETTINGS.storefront, sizeGuide: GUIDE } };

// What the page's button sends.
function tap(product: CatalogItem, size?: string, guide = GUIDE): string {
  const picker = sizePicker(product, guide);
  const choice = picker && size && size !== "unsure" ? choiceFor(picker, size) : undefined;
  const picked: OrderSize = size === "unsure" ? "unsure" : choice ? { ...choice, fits: picker?.measure && choice.inches ? `${picker.measure} ${choice.inches} in` : undefined } : null;
  return productOrderText({ ...product, href: productHref(product.sku) }, picked, site);
}

let sequence = 0;
const said = (text: string): StoredMessage => ({ id: `m${++sequence}`, direction: "inbound", source: "customer", contentType: "text", text, mediaPath: null, occurredAt: "" });
const bot = (text: string): StoredMessage => ({ ...said(text), direction: "outbound", source: "agent", deliveryState: "sent" });

type TurnOptions = {
  history?: StoredMessage[];
  state?: ConversationState;
  // The model's replies, in order; without them the AI is off.
  answers?: Record<string, unknown>[];
  language?: Language;
  firstContact?: boolean;
  website?: boolean;
  // UTC hour: 16 is 9 pm in Karachi (open), 20 is 1 am.
  hour?: number;
};

async function turn(text: string, options: TurnOptions = {}) {
  const bodies: string[] = [];
  const reasons: string[] = [];
  const details: CustomerDetails[] = [];
  const remembered: string[] = [];
  const repository = {
    ingestInbound: async () => ({
      duplicate: false, conversation: { id: "c", state: options.state ?? "bot_active", activeProductId: null, summary: null },
      contact: { displayName: "Ali", customerName: null, location: null, preferredLanguage: options.language ?? null }, inboundMessageId: "now", firstContact: options.firstContact ?? false, recentInboundCount: 1,
    }),
    loadRecentMessages: async () => options.history ?? [], loadCatalog: async () => catalog, matchProducts: async () => [], matchProductImages: async () => [], saveActions: async () => {},
    beginHandoff: async (_id: string, reason: string) => void reasons.push(reason), markHandoffPending: async () => {}, rememberProduct: async (_id: string, product: string) => void remembered.push(product),
    saveCustomerDetails: async (_chat: string, saved: CustomerDetails) => void details.push(saved), saveSummary: async () => {}, recordAgentRun: async () => {},
    ownerRepliedSince: async () => false, openHandoff: async () => ({ requestedAt: new Date().toISOString(), notificationError: null }), replayPendingActions: async () => [],
  } as unknown as BrainRepository;
  const answers = [...(options.answers ?? [])];
  const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
    bodies.push(String(init?.body));
    const payload = { language: "roman_ur", tool_calls: [], messages: [], show_products: [], handoff: { requested: false, reason: "" }, customer: { name: "", city: "" }, ...answers.shift() };
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] }, finishReason: "STOP" }] }), { status: 200 });
  });
  const at = `2026-09-28T${options.hour ?? 16}:00:00.000Z`;
  const inbound: InboundMessage = { eventId: "e", messageId: "m", chatId: CUSTOMER, phoneNumber: "920000000001", displayName: "Ali", occurredAt: at, type: "text", text };
  const { actions } = await processInboundMessage(inbound, {
    repository, supportChatId: SUPPORT, shop, now: () => new Date(at), ...(options.website === false ? {} : { siteUrl: site }),
    ...(options.answers ? { agent: { apiKey: ["k".repeat(30)], models: ["writer"], budgetMs: 20_000, fetchImpl } } : {}),
  });
  const to = (chat: string) => actions.filter((action) => action.recipientChatId === chat).map((action: OutboundAction) => (action.type === "text" ? action.text : (action.caption ?? "")));
  return { replies: to(CUSTOMER), alerts: to(SUPPORT), reasons, bodies, details, remembered, calls: bodies.length };
}

beforeEach(() => resetModelHealth());

describe("an order from the website's button", () => {
  it("is answered and passed to the team at once, without needing the AI", async () => {
    for (const answers of [undefined, []]) {
      const { replies, alerts, reasons, remembered, calls } = await turn(tap(hoodie, "L"), { answers });
      expect(replies).toEqual(["Got your order request 👍\n\n*BDG Hoodie* (BDG01)\nSize: L (chest 41-43 in)\nPrice: Rs 2,500\n\nOur team will confirm it with you here in this chat shortly."]);
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toMatch(/^New order request from the website\n/);
      expect(alerts[0]).toContain("Order: BDG Hoodie (BDG01), size L, Rs 2,500");
      expect(alerts[0]).not.toMatch(/Message:|I want to order|Reason:/);
      expect(reasons).toEqual(["Ordered on the website: BDG Hoodie (BDG01), size L"]);
      expect(remembered).toEqual([hoodie.id]);
      expect(calls).toBe(0);
    }
  });

  it("takes the price from the shop's data, whatever the message says", async () => {
    const { replies, alerts } = await turn(tap(hoodie, "L").replace("Rs 2,500", "Rs 25"));
    expect(replies[0]).toContain("Price: Rs 2,500");
    expect(alerts[0]).toContain("Rs 2,500");
    expect(`${replies[0]}${alerts[0]}`).not.toMatch(/Rs 25\b(?!,)/);
  });

  it("has the team check a size the shop hasn't recorded, and says so", async () => {
    const { replies, alerts } = await turn(tap(zara, "L"));
    expect(replies[0]).toContain("*Zara Hoodie (black)* (ZR-7)\nSize: L (chest 41-43 in)\nPrice: Rs 3,000");
    expect(replies[0]).toContain("Our team will check size L is in stock and confirm it with you here in this chat shortly.");
    expect(alerts[0]).toContain("Order: Zara Hoodie (black) (ZR-7), size L, Rs 3,000 (size not recorded, please check the shelf)");
  });

  it("needs no size for a piece that comes in one", async () => {
    const { replies, alerts } = await turn(tap(cap));
    expect(replies[0]).toContain("*NY Cap* (CP01)\nPrice: Rs 900");
    expect(alerts[0]).toContain("Order: NY Cap (CP01), Rs 900");
  });

  it("takes several orders in one message", async () => {
    const { replies, alerts, reasons } = await turn(`${tap(hoodie, "M")}\n\n${tap(jeans, "32")}`);
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatch(/BDG Hoodie[\s\S]*Size: M[\s\S]*Levi's 511 Jeans[\s\S]*Size: 32/);
    expect(alerts[0]!.match(/^Order: /gm)).toHaveLength(2);
    expect(reasons[0]).toBe("Ordered on the website: BDG Hoodie (BDG01), size M; Levi's 511 Jeans (LE31), size 32");
  });

  it("answers in the customer's language and doesn't take the page's English for theirs", async () => {
    const chat = [said("bhai hoodie hai kya?"), bot("Ji, ye dekhein 👇")];
    const roman = await turn(tap(hoodie, "L"), { history: chat });
    expect(roman.replies[0]).toBe("Aap ki order request mil gayi 👍\n\n*BDG Hoodie* (BDG01)\nSize: L (chest 41-43 in)\nQeemat: Rs 2,500\n\nHamari team jald isi chat mein aap se confirm kar legi.");
    expect(roman.details[0]?.language).toBeUndefined();
    expect((await turn(tap(hoodie, "L"), { language: "ur" })).replies[0]).toMatch(/^آپ کی آرڈر ریکویسٹ مل گئی[\s\S]*سائز: L[\s\S]*قیمت: Rs 2,500/);
  });

  it("says when the shop is closed, and introduces itself in a first message", async () => {
    const { replies } = await turn(tap(hoodie, "L"), { hour: 20, firstContact: true });
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatch(/The shop is closed right now \(.+\), so our team will confirm it with you here in this chat .+\./);
    expect(replies[0]).toMatch(/assistant/i);
  });

  it("reaches the team even while they still have to answer something else, but not twice for a second tap", async () => {
    const first = tap(hoodie, "L");
    const chat = [said(first), bot("Got your order request 👍")];
    expect((await turn(tap(jeans, "32"), { state: "handoff_requested", history: chat })).alerts[0]).toContain("Levi's 511 Jeans (LE31), size 32");
    expect((await turn(tap(hoodie, "M"), { state: "handoff_requested", history: chat })).alerts).toHaveLength(1);
    const again = await turn(first, { state: "handoff_requested", history: chat });
    expect(again.alerts).toEqual([]);
    expect(again.replies[0]).toContain("Size: L");
  });

  it("stays silent while the owner is chatting", async () => {
    expect(await turn(tap(hoodie, "L"), { state: "human_active" })).toMatchObject({ replies: [], alerts: [] });
  });

  it("still reaches the team when the piece is no longer in the catalog", async () => {
    const { alerts } = await turn(tap({ ...hoodie, sku: "OLD-55", name: "Old Hoodie" }, "L"));
    expect(alerts[0]).toMatch(/^A customer needs you[\s\S]*Wants to order[\s\S]*Old Hoodie/);
  });
});

describe("a size that isn't settled yet", () => {
  it("asks an unsure customer for their chest, and the answer completes the order", async () => {
    const asked = await turn(tap(hoodie, "unsure"));
    expect(asked.replies[0]).toMatch(/\*BDG Hoodie\* \(BDG01\)\nPrice: Rs 2,500\n\nWhat's your chest in inches\?/);
    expect(asked.alerts).toEqual([]);
    const history = [said(tap(hoodie, "unsure")), bot(asked.replies[0]!)];
    for (const [answer, size] of [["42", "L"], ["42 inch hai", "L"], ["chest 39", "M"], ["L", "L"], ["M pehenta hoon", "M"]] as const) {
      const done = await turn(answer, { history, answers: [] });
      expect(done.alerts[0], answer).toContain(`Order: BDG Hoodie (BDG01), size ${size}, Rs 2,500`);
      expect(done.replies[0], answer).toContain(`Size: ${size}`);
      expect(done.calls, answer).toBe(0);
    }
    // Also when the team was called for something else before.
    expect((await turn("42", { history, state: "handoff_requested" })).alerts).toHaveLength(1);
    // A size that's sold out after all: they pick another.
    const gone = await turn("chest 45 hai", { history });
    expect(gone.replies[0]).toContain("abhi XL size mein nahi hai. Stock mein ye hain: S, M, L. Kaunsa chahiye?");
    expect(gone.alerts).toEqual([]);
  });

  it("lets the team help when they don't know their chest either", async () => {
    const asked = await turn(tap(hoodie, "unsure"));
    const history = [said(tap(hoodie, "unsure")), bot(asked.replies[0]!)];
    for (const answer of ["pata nahi", "chest 56 hai", "not sure"]) {
      const done = await turn(answer, { history });
      expect(done.replies[0], answer).toMatch(/size chunne mein madad karegi|help you pick the size/);
      expect(done.alerts[0], answer).toContain("not sure of the size, please help them choose");
    }
  });

  it("uses the size they gave earlier in the chat", async () => {
    const { replies, alerts } = await turn(tap(hoodie, "unsure"), { history: [said("mera chest 42 hai, hoodie dikhao"), bot("Ye dekhein 👇")] });
    expect(replies[0]).toContain("Size: L (chest 41-43 in)");
    expect(alerts[0]).toContain("size L");
  });

  it("has the team help with a waist", async () => {
    const { replies, alerts } = await turn(tap(jeans, "unsure"));
    expect(replies[0]).toMatch(/Our team will help you pick the size and confirm it/);
    expect(alerts[0]).toContain("Levi's 511 Jeans (LE31), Rs 4,000 (not sure of the size, please help them choose)");
  });

  it("offers the sizes in stock when theirs has sold out, and goes on with the one they pick", async () => {
    const asked = await turn(tap(hoodie, "L").replace("Size: L", "Size: XL"));
    expect(asked.replies).toEqual(["Sorry, *BDG Hoodie* isn't available in size XL right now. In stock: S, M, L. Which one would you like?"]);
    expect(asked.alerts).toEqual([]);
    const history = [said(tap(hoodie, "XL")), bot(asked.replies[0]!)];
    expect((await turn("L kar dein", { history })).alerts[0]).toContain("Order: BDG Hoodie (BDG01), size L");
    const waist = await turn(tap(jeans, "30"));
    expect(waist.replies[0]).toContain("In stock: 32, 34.");
    expect((await turn("32", { history: [said(tap(jeans, "30")), bot(waist.replies[0]!)] })).alerts[0]).toContain("size 32");
  });

  it("goes on only with an answer: a question, a no or something new is a normal message", async () => {
    const reply = "Sorry, *BDG Hoodie* isn't available in size XL right now. In stock: S, M, L. Which one would you like?";
    const history = [said(tap(hoodie, "XL")), bot(reply)];
    for (const text of ["L hai?", "nahi rehne dein", "XL hi chahiye", "jeans dikhao size 32", "NY cap L"]) {
      expect((await turn(text, { history })).alerts.join(), text).not.toContain("New order request");
    }
    // The question was about something else.
    const moved = [said(tap(hoodie, "XL")), bot(reply), said("zara hoodie dikhao"), bot("*Zara Hoodie (black)*: aap kaunsa size pehente hain?")];
    expect((await turn("L", { history: moved })).alerts.join()).not.toContain("New order request");
  });
});

describe("a piece that has just sold out", () => {
  it("says so and shows what's like it, without calling the team", async () => {
    const { replies, alerts } = await turn(tap(soldOut, "L"));
    expect(replies[0]).toBe("Sorry, *Nike Hoodie* has just sold out.");
    expect(replies[1]).toMatch(/^You may also like:\n• .*Hoodie.* – https:\/\/huzaifa\.pk\/product\//);
    expect(replies[1]).toContain("Browse the Hoodie collection: https://huzaifa.pk/?category=hoodie");
    expect(replies[1]).not.toContain("Nike");
    expect(alerts).toEqual([]);
  });
});

describe("what they type along with it", () => {
  it("is answered by the AI after the order's own reply, and the order isn't in its message", async () => {
    const { replies, alerts, bodies } = await turn(`${tap(hoodie, "L")}\nLahore delivery kitne din mein hogi?`, { answers: [{ messages: ["Delivery 3 se 4 din mein ho jati hai."] }] });
    expect(replies).toEqual([expect.stringMatching(/^Aap ki order request mil gayi/), "Delivery 3 se 4 din mein ho jati hai."]);
    expect(alerts[0]).toContain('Also wrote: "Lahore delivery kitne din mein hogi?"');
    const context = JSON.parse(bodies[0]!).contents[0].parts[0].text as string;
    expect(context).toContain("They sent an order with the website's order button (BDG Hoodie (BDG01), size L, Rs 2,500)");
    expect(context.slice(context.lastIndexOf("Lahore delivery"))).not.toContain("I want to order");
  });

  it("is answered from the shop's own words without the AI", async () => {
    const { replies, alerts } = await turn(`${tap(hoodie, "L")}\ndelivery kitne din mein hogi?`);
    expect(replies[0]).toMatch(/order request mil gayi/);
    expect(replies.slice(1).join("\n")).toContain("Delivery 3 se 4 din mein hoti hai.");
    expect(alerts).toHaveLength(1);
    // Nothing the bot can answer by itself: the team reads it.
    const other = await turn(`${tap(hoodie, "L")}\ngift pack mein bhej dena`);
    expect(other.replies.slice(1)).toEqual(["Aap ki baqi baat bhi team dekh legi."]);
    expect(other.alerts[0]).toContain('Also wrote: "gift pack mein bhej dena"');
  });

  it("needs no answer when it's a greeting or their size", async () => {
    for (const words of ["Assalam o alaikum bhai", "mera size L hai", "please confirm"]) expect((await turn(`${tap(hoodie, "L")}\n${words}`, { answers: [] })).calls, words).toBe(0);
  });
});

describe("the order's own words", () => {
  it("never say it's placed or confirmed, in any language or state", () => {
    const open = shopStatus(shop, new Date("2026-09-28T16:00:00Z"));
    const closed = shopStatus(shop, new Date("2026-09-28T20:00:00Z"));
    const orders = [tap(hoodie, "L"), tap(zara, "L"), tap(hoodie, "unsure"), tap(jeans, "unsure"), tap(jeans, "30"), tap(soldOut, "L"), tap(cap)].map((text) => readSiteOrder(text, catalog, GUIDE)!);
    expect(orders.map((order) => order.pieces[0]!.status)).toEqual(["ready", "check", "ask", "help", "size_gone", "sold_out", "ready"]);
    for (const order of orders) {
      for (const language of ["en", "roman_ur", "ur"] as const) {
        for (const status of [open, closed]) expect(claimsOrderPlaced([siteOrderReply(order, language, status)]), `${order.pieces[0]!.status} ${language}`).toBe(false);
      }
    }
  });

  it("aren't read from any other message", () => {
    for (const text of ["I want to order", "BDG01 L order karna hai", "code BDG01", ""]) expect(readSiteOrder(text, catalog, GUIDE)).toBeNull();
  });
});
