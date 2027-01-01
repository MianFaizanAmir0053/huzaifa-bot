import type { InboundMessage, Language, OutboundAction } from "@huzaifa/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetModelHealth } from "../ai/gemini";
import type { BrainRepository, ConversationState, CustomerDetails } from "../catalog/repository";
import type { CatalogItem } from "../catalog/search";
import { DEFAULT_SHOP_SETTINGS, shopStatus } from "../shop/settings";
import { fitsText, productOrderText, type OrderSize } from "../storefront/chat";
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

// What the page's button sends, with their chest when they entered it.
function tap(product: CatalogItem, size?: string, chest?: number, guide = GUIDE): string {
  const picker = sizePicker(product, guide);
  const choice = picker && size && size !== "unsure" ? choiceFor(picker, size) : undefined;
  const picked: OrderSize = size === "unsure" ? "unsure" : choice ? { ...choice, fits: fitsText(choice.measures) } : null;
  return productOrderText({ ...product, href: productHref(product.sku) }, picked, site, chest);
}

let sequence = 0;
const said = (text: string): StoredMessage => ({ id: `m${++sequence}`, direction: "inbound", source: "customer", contentType: "text", text, mediaPath: null, occurredAt: "" });
const bot = (text: string): StoredMessage => ({ ...said(text), direction: "outbound", source: "agent", deliveryState: "sent" });

type TurnOptions = {
  history?: StoredMessage[];
  state?: ConversationState;
  // What the team was called for last.
  request?: string;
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
    ownerRepliedSince: async () => false, openHandoff: async () => ({ requestedAt: new Date().toISOString(), notificationError: null, reason: options.request ?? null }), replayPendingActions: async () => [],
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

// What goes with it comes after everything else, as a message of its own.
const GOES_WITH = expect.stringMatching(/^(?:Goes well with it|Is ke saath ye bhi acha lagega):\n• Levi's 511 Jeans – /);

describe("an order from the website's button", () => {
  it("is answered and passed to the team at once, without needing the AI", async () => {
    for (const answers of [undefined, []]) {
      const { replies, alerts, reasons, remembered, calls } = await turn(tap(hoodie, "L"), { answers });
      expect(replies).toEqual(["Got your order request 👍\n\n*BDG Hoodie* (BDG01)\nSize: L (chest 41-43 in, waist 35-37 in, sleeve 34-35 in)\nPrice: Rs 2,500\n✅ Size L is in stock\n\n*Order status*\n✅ Our team has your request\n⏳ Next: our team confirms it with you here in this chat\n\nThat's all we need from you. To change or add something, just write it here.", GOES_WITH]);
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toMatch(/^New order request from the website\n/);
      expect(alerts[0]).toContain("Order: BDG Hoodie (BDG01), size L (chest 41-43 in, waist 35-37 in, sleeve 34-35 in), Rs 2,500");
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
    expect(replies[0]).toContain("*Zara Hoodie (black)* (ZR-7)\nSize: L (chest 41-43 in, waist 35-37 in, sleeve 34-35 in)\nPrice: Rs 3,000");
    expect(replies[0]).toContain("\n✅ This piece is in stock\n\n*Order status*\n✅ Our team has your request\n⏳ Next: our team checks size L\n▫️ Then it confirms your order here in this chat\n\n");
    expect(alerts[0]).toContain("Order: Zara Hoodie (black) (ZR-7), size L (chest 41-43 in, waist 35-37 in, sleeve 34-35 in), Rs 3,000 (size not recorded, please check the shelf)");
  });

  it("names a colour they asked for before, which nobody recorded", async () => {
    const asked = [said("red bdg hoodie hai?"), bot("Team colour check kar ke batayegi.")];
    const { replies } = await turn(tap(hoodie, "L"), { history: asked, language: "en" });
    expect(replies[0]).toContain("✅ Size L is in stock\n\n*Order status*\n✅ Our team has your request\n⏳ Next: our team checks the colour (red)\n▫️ Then");
    // This one is recorded as black.
    expect((await turn(tap(zara, "L"), { history: asked, language: "en" })).replies[0]).toContain("our team checks size L\n");
  });

  it("passes on the exact chest they entered, and tells the team when the chart gives it another size", async () => {
    const { replies, alerts, reasons } = await turn(tap(hoodie, "L", 42.5));
    expect(replies[0]).toContain("Size: L (chest 41-43 in, waist 35-37 in, sleeve 34-35 in)\nYour chest: 42.5 in\nPrice: Rs 2,500");
    expect(alerts[0]).toContain("size L (chest 41-43 in, waist 35-37 in, sleeve 34-35 in), their chest 42.5 in, Rs 2,500");
    // Not a second time below the order.
    expect(alerts[0]).not.toContain("Their chest");
    expect(reasons).toEqual(["Ordered on the website: BDG Hoodie (BDG01), size L, chest 42.5 in"]);
    const tight = await turn(tap(hoodie, "M", 42));
    expect(tight.alerts[0]).toContain("size M (chest 38-40 in, waist 32-34 in, sleeve 33-34 in), their chest 42 in (size L by the chart), Rs 2,500");
    expect(tight.replies[0]).toContain("Size: M (chest 38-40 in, waist 32-34 in, sleeve 33-34 in)\nYour chest: 42 in");
    const urdu = await turn(tap(zara, "L", 42), { history: [said("بھائی ہوڈی ہے؟")] });
    expect(urdu.replies[0]).toContain("آپ کا سینہ: 42 in");
    // Said in the chat before, not in the order.
    expect((await turn(tap(hoodie, "M"), { history: [said("mera chest 42 hai, hoodie dikhao"), bot("Ye dekhein 👇")] })).alerts[0]).toContain("\nTheir chest: 42 in (size L by the chart)\n");
    expect((await turn(tap(jeans, "32"), { history: [said("mera chest 42 hai, hoodie dikhao"), bot("Ye dekhein 👇")] })).alerts[0]).not.toMatch(/their chest/i);
  });

  it("needs no size for a piece that comes in one", async () => {
    const { replies, alerts } = await turn(tap(cap));
    expect(replies[0]).toContain("*NY Cap* (CP01)\nPrice: Rs 900");
    expect(alerts[0]).toContain("Order: NY Cap (CP01), Rs 900");
  });

  it("takes several orders in one message", async () => {
    const { replies, alerts, reasons } = await turn(`${tap(hoodie, "M")}\n\n${tap(jeans, "32")}`);
    expect(replies).toEqual([expect.stringMatching(/BDG Hoodie[\s\S]*Size: M[\s\S]*Levi's 511 Jeans[\s\S]*Size: 32/), expect.stringMatching(/^Goes well with it:\n• NY Cap – /)]);
    expect(alerts[0]!.match(/^Order: /gm)).toHaveLength(2);
    expect(reasons[0]).toBe("Ordered on the website: BDG Hoodie (BDG01), size M; Levi's 511 Jeans (LE31), size 32");
  });

  it("answers in the customer's language and doesn't take the page's English for theirs", async () => {
    const chat = [said("bhai hoodie hai kya?"), bot("Ji, ye dekhein 👇")];
    const roman = await turn(tap(hoodie, "L"), { history: chat });
    expect(roman.replies[0]).toBe("Aap ki order request mil gayi 👍\n\n*BDG Hoodie* (BDG01)\nSize: L (chest 41-43 in, waist 35-37 in, sleeve 34-35 in)\nQeemat: Rs 2,500\n✅ L size stock mein hai\n\n*Order status*\n✅ Request team ko mil gayi\n⏳ Ab team isi chat mein aap se confirm karegi\n\nAap ko ab kuch aur nahi karna. Kuch badalna ya add karna ho to yahin likh dein.");
    expect(roman.details[0]?.language).toBeUndefined();
    expect((await turn(tap(hoodie, "L"), { language: "ur" })).replies[0]).toMatch(/^آپ کی آرڈر ریکویسٹ مل گئی[\s\S]*سائز: L[\s\S]*قیمت: Rs 2,500/);
  });

  it("says when the shop is closed, and introduces itself in a first message", async () => {
    const { replies } = await turn(tap(hoodie, "L"), { hour: 20, firstContact: true });
    expect(replies).toEqual([expect.any(String), GOES_WITH]);
    expect(replies[0]).toMatch(/✅ Our team has your request\n⏳ The shop is closed right now \(.+\)\. Once it opens \(.+\), our team confirms it with you here in this chat\n/);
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
    // Sent again with their chest filled in: the team hears that. In one message, it counts once.
    const measured = tap(hoodie, "L", 42);
    expect((await turn(measured, { state: "handoff_requested", history: chat })).alerts[0]).toContain("their chest 42 in");
    expect((await turn(measured, { state: "handoff_requested", history: [said(measured), bot("Got your order request 👍")] })).alerts).toEqual([]);
    expect((await turn(`${first}\n\n${measured}`)).alerts[0]!.match(/^Order: .*$/gm)).toEqual([expect.stringContaining("their chest 42 in")]);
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
    expect(asked.replies[0]).toMatch(/\*BDG Hoodie\* \(BDG01\)\nPrice: Rs 2,500\n✅ This piece is in stock\n\nWhat's your chest in inches\?/);
    expect(asked.alerts).toEqual([]);
    const history = [said(tap(hoodie, "unsure")), bot(asked.replies[0]!)];
    for (const [answer, size] of [["42", "L"], ["42 inch hai", "L"], ["chest 39", "M"], ["L", "L"], ["M pehenta hoon", "M"]] as const) {
      const done = await turn(answer, { history, answers: [] });
      expect(done.alerts[0], answer).toMatch(new RegExp(`Order: BDG Hoodie \\(BDG01\\), size ${size} \\(chest [\\d-]+ in, waist [\\d-]+ in, sleeve [\\d-]+ in\\)${/\d/.test(answer) ? `, their chest ${answer.match(/\d+/)![0]} in` : ""}, Rs 2,500`));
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
      expect(done.replies[0], answer).toMatch(/size chunne mein aap ki madad karegi|helps you pick the size/);
      expect(done.alerts[0], answer).toContain(`${answer === "chest 56 hai" ? "(BDG01), their chest 56 in, " : "(BDG01), "}Rs 2,500 (not sure of the size, please help them choose)`);
    }
  });

  it("goes by the chest entered with the order, and never asks for it again", async () => {
    const { replies, alerts } = await turn(tap(hoodie, "unsure", 42));
    expect(replies[0]).toContain("Size: L (chest 41-43 in, waist 35-37 in, sleeve 34-35 in)\nYour chest: 42 in\nPrice: Rs 2,500\n✅ Size L is in stock\n\n*Order status*\n✅ Our team has your request\n");
    expect(alerts[0]).toContain("size L (chest 41-43 in, waist 35-37 in, sleeve 34-35 in), their chest 42 in, Rs 2,500");
    // Outside the chart, or sold out in that size.
    const large = await turn(tap(hoodie, "unsure", 56));
    expect(large.replies[0]).toMatch(/Your chest: 56 in\n[^]*helps you pick the size/);
    expect(large.replies[0]).not.toContain("What's your chest");
    expect(large.alerts[0]).toContain("their chest 56 in, Rs 2,500 (not sure of the size, please help them choose)");
    expect((await turn(tap(hoodie, "unsure", 45))).replies[0]).toContain("isn't available in size XL right now. In stock: S, M, L.");
  });

  it("uses the size they gave earlier in the chat", async () => {
    const { replies, alerts } = await turn(tap(hoodie, "unsure"), { history: [said("mera chest 42 hai, hoodie dikhao"), bot("Ye dekhein 👇")] });
    expect(replies[0]).toContain("Size: L (chest 41-43 in, waist 35-37 in, sleeve 34-35 in)");
    expect(alerts[0]).toContain("size L");
  });

  it("has the team help with a waist", async () => {
    const { replies, alerts } = await turn(tap(jeans, "unsure"));
    expect(replies[0]).toMatch(/Next: our team helps you pick the size\n▫️ Then it confirms your order/);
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
    // The question was about something else: that piece is the one they order now.
    const moved = [said(tap(hoodie, "XL")), bot(reply), said("zara hoodie dikhao"), bot("*Zara Hoodie (black)*: aap kaunsa size pehente hain?")];
    expect((await turn("L", { history: moved })).reasons).toEqual(["Wants to order: Zara Hoodie (black), size L (check the size)"]);
  });
});

describe("a chest they send after the order", () => {
  const IN_SHORT = "*Order status*: request team ke paas hai ✅ confirm hona baqi ⏳";
  const invited = [said("bdg hoodie L order karna hai"), bot("Team aap se confirm karegi.\n\nSize L: chest 41-43 in\nRecommended: apna exact chest bhi inches mein bata dein, team usi hisaab se fitting dekh legi.")];
  const inWords = { state: "handoff_requested", history: invited, request: "Wants to order: BDG Hoodie, size L" } as const;

  it("goes to the team too, with what they ordered", async () => {
    const { replies, alerts, reasons } = await turn("42", inWords);
    expect(replies).toEqual([`Shukriya, note kar liya 👍\n\nSize L: chest 41-43 in, waist 35-37 in, sleeve 34-35 in\nAap ka chest: 42 in`, IN_SHORT]);
    expect(alerts[0]).toContain("Reason: Sent their exact chest, 42 in (Wants to order: BDG Hoodie, size L)\nProduct: BDG Hoodie (BDG01), Rs 2,500\nSize: L (chest 41-43 in, waist 35-37 in, sleeve 34-35 in)\nIn stock: 5 in size L\nTheir chest: 42 in\n");
    // Our question stood below the piece's card.
    const below = [invited[0]!, bot(invited[1]!.text!.replace("\n\nSize L", "\n\n*BDG Hoodie*\nQeemat: Rs 2,500\nSizes: S, M, L\n\nSize L"))];
    expect((await turn("42", { ...inWords, history: below })).reasons).toEqual(reasons);
    // Corrected later: that order's own words once, and the size the chart gives it.
    const corrected = await turn("sorry, chest 45 hai", { ...inWords, history: [...invited, said("42"), bot(replies[0]!)], request: reasons[0] });
    expect(corrected.reasons).toEqual(["Sent their exact chest, 45 in (Wants to order: BDG Hoodie, size L)"]);
    expect(corrected.alerts[0]).toContain("Their chest: 45 in (size XL by the chart)");
    // The same again is nothing new.
    expect((await turn("chest 42 hai", { ...inWords, history: [...invited, said("42"), bot(replies[0]!)] })).alerts).toEqual([]);
  });

  it("goes along with an order from the website as well, and with the AI's reply", async () => {
    const history = [said(tap(hoodie, "L")), bot("Got your order request 👍")];
    const request = "Ordered on the website: BDG Hoodie (BDG01), size L";
    const { replies, alerts, bodies } = await turn("mera chest 42 hai, kal tak mil jayegi?", { state: "handoff_requested", history, request, answers: [{ messages: ["Shukriya! Delivery ka team bata degi."] }] });
    expect(replies.join("\n")).toMatch(/Shukriya! Delivery ka team bata degi\.\n\nSize L: chest 41-43 in[^\n]*\nAap ka chest: 42 in\n/);
    expect(replies.at(-1)).toBe(IN_SHORT);
    expect(alerts[0]).toContain(`Reason: Sent their exact chest, 42 in (${request})`);
    expect(bodies[0]).toContain("They sent their exact chest (42 in) for the order the team already has");
  });

  it("is of no use for jeans, or for a question the team has", async () => {
    const denim = [said("511 jeans 32 order karna hai"), bot("Team aap se confirm karegi.")];
    expect((await turn("mera chest 42 hai", { ...inWords, history: denim, request: "Wants to order: Levi's 511 Jeans, size 32" })).alerts).toEqual([]);
    expect((await turn("mera chest 42 hai", { ...inWords, request: "Asks about the fabric of BDG Hoodie" })).reasons.join()).not.toContain("exact chest");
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
    expect(replies).toEqual([expect.stringMatching(/^Aap ki order request mil gayi/), "Delivery 3 se 4 din mein ho jati hai.", GOES_WITH]);
    expect(alerts[0]).toContain('Also wrote: "Lahore delivery kitne din mein hogi?"');
    const context = JSON.parse(bodies[0]!).contents[0].parts[0].text as string;
    expect(context).toContain("They sent an order with the website's order button (BDG Hoodie (BDG01), size L (chest 41-43 in, waist 35-37 in, sleeve 34-35 in), Rs 2,500)");
    expect(context.slice(context.lastIndexOf("Lahore delivery"))).not.toContain("I want to order");
  });

  it("is answered from the shop's own words without the AI", async () => {
    const { replies, alerts } = await turn(`${tap(hoodie, "L")}\ndelivery kitne din mein hogi?`);
    expect(replies[0]).toMatch(/order request mil gayi/);
    expect(replies.slice(1).join("\n")).toContain("Delivery 3 se 4 din mein hoti hai.");
    expect(alerts).toHaveLength(1);
    // Nothing the bot can answer by itself: the team reads it.
    const other = await turn(`${tap(hoodie, "L")}\ngift pack mein bhej dena`);
    expect(other.replies.slice(1)).toEqual(["Aap ki baqi baat bhi team dekh legi.", GOES_WITH]);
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
