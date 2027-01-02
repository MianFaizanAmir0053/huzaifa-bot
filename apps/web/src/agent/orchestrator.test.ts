import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InboundMessage, OutboundAction } from "@huzaifa/contracts";
import { resetModelHealth } from "../ai/gemini";
import type { AgentRunRecord, BrainRepository, ConversationState, CustomerDetails, IngestResult, OpenHandoff } from "../catalog/repository";
import type { CatalogItem } from "../catalog/search";
import type { PhotoHit, SemanticHit } from "../catalog/semantic";
import { DEFAULT_SHOP_SETTINGS } from "../shop/settings";
import type { StoredMessage } from "./memory";
import { asksAboutOrder, capActions, processInboundMessage, speaksOfPlacedOrder, wantsToOrder, withoutOrderWords, type OrchestratorDependencies } from "./orchestrator";

const product = (partial: Partial<CatalogItem> & Pick<CatalogItem, "id" | "name" | "category">): CatalogItem => ({
  sku: partial.id.toUpperCase(),
  description: "",
  color: null,
  material: null,
  styleTags: [],
  aliases: [],
  pricePkr: 3000,
  createdAt: "2026-09-01T00:00:00Z",
  variants: [{ size: "M", normalizedSize: "M", stockQty: 3 }],
  imagePaths: [],
  aiText: "",
  ...partial,
});

const blueShirt = product({ id: "11111111-1111-4111-8111-111111111111", name: "Oxford Shirt", category: "shirt", color: "blue", pricePkr: 2800, createdAt: "2026-09-03T00:00:00Z" });
const redKurta = product({
  id: "22222222-2222-4222-8222-222222222222",
  name: "Ruby Kurta",
  category: "kurta",
  color: "red",
  pricePkr: 3200,
  imagePaths: ["products/22222222-2222-4222-8222-222222222222/a.jpg"],
  variants: [
    { size: "S", normalizedSize: "S", stockQty: 1 },
    { size: "M", normalizedSize: "M", stockQty: 0 },
  ],
  createdAt: "2026-09-02T00:00:00Z",
});
const greenKurta = product({ id: "33333333-3333-4333-8333-333333333333", name: "Emerald Lawn Kurta", category: "kurta", color: "green", material: "lawn", pricePkr: 4500 });

class FakeRepository implements BrainRepository {
  state: ConversationState = "bot_active";
  saved: { actions: OutboundAction[]; customerChatId: string }[] = [];
  runs: AgentRunRecord[] = [];
  handoffs: string[][] = [];
  pendingMarked = 0;
  details: CustomerDetails[] = [];
  summaries: string[] = [];
  extras: Partial<IngestResult> = {};
  history: StoredMessage[] = [];
  constructor(readonly catalog: CatalogItem[] = [blueShirt, redKurta, greenKurta]) {}

  async ingestInbound(): Promise<IngestResult> {
    return {
      duplicate: false,
      conversation: { id: "conversation-1", state: this.state, activeProductId: null, summary: null },
      contact: { displayName: "Faizan", customerName: null, location: null, preferredLanguage: null },
      inboundMessageId: "in-current",
      firstContact: false,
      recentInboundCount: 1,
      totalMessages: 5,
      ...this.extras,
    };
  }
  async loadRecentMessages(): Promise<StoredMessage[]> {
    return this.history;
  }
  async loadCatalog(): Promise<CatalogItem[]> {
    return this.catalog;
  }
  async saveActions(_conversationId: string, actions: OutboundAction[], customerChatId: string): Promise<void> {
    this.saved.push({ actions, customerChatId });
  }
  async beginHandoff(_conversationId: string, _reason: string, _actionId: string, productIds: string[]): Promise<void> {
    if (this.failBeginHandoff) throw new Error("rpc down");
    this.handoffs.push(productIds);
  }
  async markHandoffPending(): Promise<void> {
    this.pendingMarked += 1;
  }
  async rememberProduct(): Promise<void> {}
  async saveCustomerDetails(_chatId: string, details: CustomerDetails): Promise<void> {
    this.details.push(details);
  }
  async saveSummary(_conversationId: string, summary: string): Promise<void> {
    this.summaries.push(summary);
  }
  async recordAgentRun(run: AgentRunRecord): Promise<void> {
    this.runs.push(run);
  }
  ownerTyped = false;
  openHandoffInfo: OpenHandoff | null = null;
  replay: OutboundAction[] = [];
  failBeginHandoff = false;
  async ownerRepliedSince(): Promise<boolean> {
    return this.ownerTyped;
  }
  async openHandoff(): Promise<OpenHandoff | null> {
    return this.openHandoffInfo;
  }
  async replayPendingActions(): Promise<OutboundAction[]> {
    return this.replay;
  }
  semantic: SemanticHit[] = [];
  semanticQueries = 0;
  async matchProducts(): Promise<SemanticHit[]> {
    this.semanticQueries += 1;
    return this.semantic;
  }
  photo: PhotoHit[] = [];
  photoQueries: { count: number; minSimilarity: number }[] = [];
  async matchProductImages(_embedding: readonly number[], count: number, minSimilarity: number): Promise<PhotoHit[]> {
    this.photoQueries.push({ count, minSimilarity });
    return this.photo;
  }
}

const message = (text: string, extra: Partial<InboundMessage> = {}): InboundMessage => ({
  eventId: "evt-1",
  messageId: "msg-1",
  chatId: "98100000000068@lid",
  occurredAt: "2026-09-28T16:00:00.000Z",
  type: "text",
  text,
  ...extra,
});

const texts = (actions: OutboundAction[]) => actions.flatMap((action) => (action.type === "text" ? [action.text] : []));
const deps = (repository: FakeRepository, extra: Partial<OrchestratorDependencies> = {}): OrchestratorDependencies => ({
  repository,
  supportChatId: "923249469424@c.us",
  publicUrl: (path) => `https://project.supabase.co/storage/v1/object/public/product-images/${path}`,
  // 16:00 UTC = 21:00 in Karachi: shop open (default hours 11–22).
  now: () => new Date("2026-09-28T16:00:00Z"),
  ...extra,
});

// Gemini generateContent response carrying the agent's JSON.
const gemini = (payload: Record<string, unknown>) =>
  new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  language: "roman_ur",
                  tool_calls: [],
                  messages: [],
                  show_products: [],
                  handoff: { requested: false, reason: "" },
                  customer: { name: "", city: "" },
                  ...payload,
                }),
              },
            ],
          },
          finishReason: "STOP",
        },
      ],
      usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 60 },
    }),
    { status: 200 },
  );

const agentDeps = (fetchImpl: typeof fetch) => ({ apiKey: ["k".repeat(30)], models: ["writer"], budgetMs: 20_000, fetchImpl });

beforeEach(() => resetModelHealth());

describe("rules only (Gemini unavailable) — the four messages from the real chat", () => {
  it('"Hii brother" gets a friendly greeting, not a failed product search', async () => {
    const repository = new FakeRepository();
    const response = await processInboundMessage(message("Hii brother"), deps(repository));
    const reply = texts(response.actions).join(" ");
    expect(reply).toMatch(/what are you looking for|kya dhoond/i);
    expect(reply).not.toMatch(/couldn't find|nahi mili/i);
    expect(response.actions.every((action) => action.type === "text")).toBe(true);
  });

  it('"red shirt available ha?" says it is not available and shows the closest items with photo and DB price', async () => {
    const repository = new FakeRepository();
    const response = await processInboundMessage(message("Yr apke paas red shirt available ha?"), deps(repository));
    expect(texts(response.actions)[0]).toMatch(/red shirt abhi available nahi/i);
    const card = response.actions.find((action) => action.type === "image");
    expect(card).toMatchObject({ type: "image", url: expect.stringContaining("/product-images/products/22222222") });
    expect(card?.type === "image" ? card.caption : "").toContain("Rs 3,200");
    // The wrong-colour shirt is never presented as the answer.
    expect(texts(response.actions)[0]).not.toContain("Oxford Shirt");
  });

  it('"Aap kon ho muje call pe baat krni ha" hands off and alerts the owner, bot keeps helping', async () => {
    const repository = new FakeRepository();
    const response = await processInboundMessage(message("Aap kon ho muje call pe baat krni ha"), deps(repository));
    const alert = response.actions.find((action) => action.recipientChatId === "923249469424@c.us");
    expect(alert?.type === "text" ? alert.text : "").toMatch(/^A customer needs you\n/);
    expect(alert?.type === "text" ? alert.text : "").toContain("Reason: Customer asked for a person");
    expect(repository.handoffs).toHaveLength(1);
    expect(repository.pendingMarked).toBe(1);
    expect(texts(response.actions)[0]).toMatch(/^Main shop ka automated assistant hoon\. .*team/);
    // saveActions gets the customer's chat id so the alert is stored as a system message, out of chat memory.
    expect(repository.saved[0]?.customerChatId).toBe("98100000000068@lid");
  });

  it('"Apke paas kya available ha abhi" shows an overview with the most stocked items', async () => {
    const repository = new FakeRepository();
    const response = await processInboundMessage(message("Apke paas kya available ha abhi"), deps(repository));
    expect(texts(response.actions)[0]).toMatch(/hamare paas .*kurta/i);
    expect(response.actions.some((action) => action.type === "image")).toBe(true);
  });
});

describe("pausing and handoff v2", () => {
  it("stays silent while the owner is chatting", async () => {
    const repository = new FakeRepository();
    repository.state = "human_active";
    const response = await processInboundMessage(message("hello?"), deps(repository));
    expect(response.actions).toEqual([]);
  });

  it("keeps helping without a second alert while the team is already notified", async () => {
    const repository = new FakeRepository();
    repository.state = "handoff_requested";
    const response = await processInboundMessage(message("human please"), deps(repository));
    expect(repository.handoffs).toHaveLength(0);
    expect(response.actions.every((action) => action.recipientChatId !== "923249469424@c.us")).toBe(true);
    expect(texts(response.actions)[0]).toMatch(/already/i);
  });

  it("stops replying to a chat that floods messages", async () => {
    const repository = new FakeRepository();
    repository.extras = { recentInboundCount: 12 };
    const response = await processInboundMessage(message("kurta"), deps(repository));
    expect(response.actions).toEqual([]);
    expect(repository.runs[0]?.outcome).toBe("throttled");
  });
});

describe("agent path", () => {
  it("lets the model write the words while code renders name, price and sizes", async () => {
    const repository = new FakeRepository();
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      gemini({ messages: ["Red shirt to abhi nahi hai bhai, lekin {{product:P1}} same rang mein hai 👇", "Kaunsa size chahiye?"], show_products: ["P1"] }),
    );
    const response = await processInboundMessage(message("Yr apke paas red shirt available ha?"), deps(repository, { agent: agentDeps(fetchImpl) }));
    // Right after the new card: a related piece, written by code from the database; the model's question stays last.
    expect(response.actions.map((action) => action.type)).toEqual(["text", "image", "text", "text"]);
    expect(texts(response.actions)[0]).toContain("*Ruby Kurta*");
    expect(texts(response.actions).slice(1)).toEqual(["Ye bhi pasand aa sakte hain:\n• Emerald Lawn Kurta (green) – Rs 4,500", "Kaunsa size chahiye?"]);
    const card = response.actions[1];
    expect(card?.type === "image" ? card.caption : "").toMatch(/^\*Ruby Kurta \(red\)\*\nQeemat: Rs 3,200\nSizes: S$/);
    expect(repository.runs[0]).toMatchObject({ model: "writer", outcome: "reply_products", candidateProductIds: [redKurta.id] });
  });

  it("gives the model chat history, customer profile and the pre-search results", async () => {
    const repository = new FakeRepository();
    repository.history = [
      { id: "h1", direction: "inbound", source: "customer", contentType: "text", text: "Salam bhai", mediaPath: null, occurredAt: "2026-09-28T15:50:00Z" },
      { id: "h2", direction: "outbound", source: "agent", contentType: "text", text: "Walaikum assalam! Kya dhoond rahe hain?", mediaPath: null, occurredAt: "2026-09-28T15:50:05Z" },
      { id: "h3", direction: "outbound", source: "system", contentType: "text", text: "A customer needs you", mediaPath: null, occurredAt: "2026-09-28T15:51:00Z" },
    ];
    const fetchImpl = vi.fn<typeof fetch>(async () => gemini({ messages: ["Ji bilkul!"] }));
    await processInboundMessage(message("red kurta hai?"), deps(repository, { agent: agentDeps(fetchImpl) }));
    const body = JSON.parse(String(fetchImpl.mock.calls[0]![1]?.body));
    const context = body.contents[0].parts[0].text as string;
    expect(context).toContain("Customer: Salam bhai");
    expect(context).toContain("You: Walaikum assalam!");
    expect(context).not.toContain("A customer needs you");
    expect(context).toContain('WhatsApp name "Faizan"');
    expect(context).toMatch(/Matches:\n\[P1\] Ruby Kurta/);
    expect(body.systemInstruction.parts[0].text).toContain("Never type prices");
  });

  it("runs a tool round when the model asks for one", async () => {
    const repository = new FakeRepository();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(gemini({ tool_calls: [{ name: "search_products", category: "kurta", color: "green", size: "", max_price: 0, text: "", product_id: "" }] }))
      .mockResolvedValueOnce(gemini({ messages: ["Ye dekhein 👇"], show_products: ["P1"] }));
    const response = await processInboundMessage(message("aur koi colour?"), deps(repository, { agent: agentDeps(fetchImpl) }));
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(String(fetchImpl.mock.calls[1]![1]?.body));
    const toolTurn = secondBody.contents.at(-1).parts[0].text as string;
    expect(toolTurn).toContain("TOOL RESULTS");
    expect(toolTurn).toContain("Emerald Lawn Kurta");
    const ref = toolTurn.match(/\[(P\d+)\] Emerald Lawn Kurta/)![1];
    expect(repository.runs[0]?.diagnostics).toMatchObject({ calls: 2, tools: ["search_products"] });
    expect(ref).toBeTruthy();
    expect(response.actions.length).toBeGreaterThan(0);
  });

  it("rejects typed prices, asks for one rewrite, and uses the clean version", async () => {
    const repository = new FakeRepository();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(gemini({ messages: ["{{product:P1}} sirf Rs 2,000 ka hai!"], show_products: ["P1"] }))
      .mockResolvedValueOnce(gemini({ messages: ["{{product:P1}} bohat acha hai 👇"], show_products: ["P1"] }));
    const response = await processInboundMessage(message("red kurta"), deps(repository, { agent: agentDeps(fetchImpl) }));
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(String(fetchImpl.mock.calls[1]![1]?.body));
    expect(secondBody.contents.at(-1).parts[0].text).toContain('Your reply was rejected: typed a price, discount or other amount; product prices come only from the product cards (in "{{product:P1}} sirf Rs 2,000 ka hai!")');
    expect(texts(response.actions).join(" ")).not.toContain("2,000");
  });

  it("strips invented facts if the rewrite is still wrong", async () => {
    const repository = new FakeRepository();
    const fetchImpl = vi.fn<typeof fetch>(async () => gemini({ messages: ["Ye lijiye. Sirf 2 pieces left hain, Rs 1500 mein!"], show_products: ["P1"] }));
    const response = await processInboundMessage(message("red kurta"), deps(repository, { agent: agentDeps(fetchImpl) }));
    const reply = texts(response.actions).join(" ");
    expect(reply).toContain("Ye lijiye.");
    expect(reply).not.toMatch(/1500|pieces left/);
    expect(repository.runs[0]?.diagnostics).toMatchObject({ issues: expect.arrayContaining([expect.stringContaining("price")]) });
  });

  it("falls back to rules when every model fails, and records why", async () => {
    const repository = new FakeRepository();
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ error: { message: "overloaded" } }), { status: 503 }));
    const response = await processInboundMessage(message("Hii brother"), deps(repository, { agent: agentDeps(fetchImpl) }));
    expect(texts(response.actions)[0]).toMatch(/kya dhoond|looking for/i);
    expect(repository.runs[0]).toMatchObject({ outcome: "fallback", errorCode: "agent_http_503" });
  });

  it("alerts the owner when the model decides a person is needed", async () => {
    const repository = new FakeRepository();
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      gemini({
        messages: ["Bulk order ke liye main team ko bata deta hoon, wo jald rabta karenge."],
        handoff: { requested: true, reason: "Wholesale order" },
        customer: { name: "Ali", city: "Lahore" },
      }),
    );
    const response = await processInboundMessage(message("mujhe 50 kurtay chahiye shop ke liye, main Ali Lahore se"), deps(repository, { agent: agentDeps(fetchImpl) }));
    const alert = response.actions.find((action) => action.recipientChatId === "923249469424@c.us");
    expect(alert?.type === "text" ? alert.text : "").toContain("Reason: Wholesale order");
    expect(repository.details.at(-1)).toMatchObject({ name: "Ali", location: "Lahore" });
  });

  it("refreshes the conversation summary after the reply", async () => {
    const repository = new FakeRepository();
    // Refreshed every 4th customer message once there are 7+.
    repository.extras = { inboundTotal: 8 };
    const tasks: (() => Promise<void>)[] = [];
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(gemini({ messages: ["Ji!"] }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: "Ali from Lahore wants a red kurta, size S." }) }] } }] }), { status: 200 }),
      );
    await processInboundMessage(message("ok"), deps(repository, { agent: agentDeps(fetchImpl), defer: (task) => tasks.push(task) }));
    expect(repository.summaries).toEqual([]);
    await Promise.all(tasks.map((task) => task()));
    expect(repository.summaries).toEqual(["Ali from Lahore wants a red kurta, size S."]);
  });
});

describe("review fixes", () => {
  it("ignores messages from the support number (the owner replying to an alert)", async () => {
    const repository = new FakeRepository();
    const response = await processInboundMessage(message("ok", { chatId: "923249469424@c.us" }), deps(repository));
    expect(response.actions).toEqual([]);
    const viaLid = await processInboundMessage(message("call me", { chatId: "555@lid", phoneNumber: "923249469424" }), deps(repository));
    expect(viaLid.actions).toEqual([]);
    expect(repository.handoffs).toHaveLength(0);
  });

  it("drops its reply and never flips the takeover when the owner typed during the turn", async () => {
    const repository = new FakeRepository();
    repository.ownerTyped = true;
    const response = await processInboundMessage(message("human please"), deps(repository));
    expect(response.actions).toEqual([]);
    expect(repository.handoffs).toHaveLength(0);
    expect(repository.pendingMarked).toBe(0);
    expect(repository.runs[0]?.outcome).toBe("owner_took_over");
  });

  it("replays undelivered actions when the gateway retries a processed message", async () => {
    const repository = new FakeRepository();
    repository.extras = { duplicate: true };
    repository.replay = [{ actionId: "7c3a4f0e-8f7b-4a3e-9f58-7bb1d0a4a111", recipientChatId: "98100000000068@lid", type: "text", text: "Ji bilkul!" }];
    const response = await processInboundMessage(message("red kurta"), deps(repository));
    expect(response).toMatchObject({ duplicate: true, actions: repository.replay });
  });

  it("still alerts the owner and replies when the handoff bookkeeping fails", async () => {
    const repository = new FakeRepository();
    repository.failBeginHandoff = true;
    const response = await processInboundMessage(message("mujhe insaan se baat karni hai"), deps(repository));
    expect(response.actions.some((action) => action.recipientChatId === "923249469424@c.us")).toBe(true);
    expect(response.actions.some((action) => action.recipientChatId !== "923249469424@c.us")).toBe(true);
    expect(repository.runs[0]?.errorCode).toBe("handoff_db_failed");
  });

  it("re-alerts only when the first alert failed or went unanswered for hours", async () => {
    const repository = new FakeRepository();
    repository.state = "handoff_requested";
    repository.openHandoffInfo = { requestedAt: new Date().toISOString(), notificationError: null };
    let response = await processInboundMessage(message("human please"), deps(repository));
    expect(response.actions.some((action) => action.recipientChatId === "923249469424@c.us")).toBe(false);
    repository.openHandoffInfo = { requestedAt: new Date().toISOString(), notificationError: "send_failed" };
    response = await processInboundMessage(message("human please"), deps(repository));
    expect(response.actions.some((action) => action.recipientChatId === "923249469424@c.us")).toBe(true);
  });

  it("only treats explicit phrases as a request for a person", async () => {
    const { wantsPerson } = await import("./orchestrator");
    for (const text of ["what do you call this colour?", "can I pick up in person?", "phone pe order ho sakta?", "staff uniform bulk", "banda 2 suit le sakta?", "فون نمبر"]) {
      expect(wantsPerson(text), text).toBe(false);
    }
    for (const text of ["mujhe insaan se baat karni hai", "call me please", "I want to talk to the owner", "manager se baat karwao", "مجھے کال کریں", "human"]) {
      expect(wantsPerson(text), text).toBe(true);
    }
  });

  it("gives the product under discussion the first ref", async () => {
    const repository = new FakeRepository();
    repository.history = [{ id: "h1", direction: "outbound", source: "agent", contentType: "image", text: "*Emerald Lawn Kurta*", mediaPath: `products/${greenKurta.id}/a.jpg`, occurredAt: "" }];
    const fetchImpl = vi.fn<typeof fetch>(async () => gemini({ messages: ["Ji, {{size:P1:M}}."] }));
    const response = await processInboundMessage(message("M hai is mein?"), deps(repository, { agent: agentDeps(fetchImpl) }));
    expect(texts(response.actions)[0]).toBe("Ji, *Emerald Lawn Kurta* mein M size available hai.");
  });
});

describe("review fixes (second pass)", () => {
  it("doesn't page the owner when a customer asks whether the bot is human", async () => {
    const { wantsPerson } = await import("./orchestrator");
    for (const text of ["are you human?", "Are you a real person or a bot?", "is this a bot", "aap insaan ho?"]) expect(wantsPerson(text), text).toBe(false);
    expect(wantsPerson("are you human? I want to talk to a human")).toBe(true);
  });

  it("after the owner took over, a retried turn replays only the alert to the owner", async () => {
    const repository = new FakeRepository();
    repository.state = "human_active";
    repository.extras = { duplicate: true };
    repository.replay = [
      { actionId: "a1", recipientChatId: "98100000000068@lid", type: "text", text: "Old bot reply" },
      { actionId: "a2", recipientChatId: "923249469424@c.us", type: "text", text: "A customer needs you" },
    ];
    const response = await processInboundMessage(message("hello?"), deps(repository));
    expect(response.actions.map((action) => action.actionId)).toEqual(["a2"]);
  });

  it("still alerts the owner when every draft was rejected but the model asked for a handoff", async () => {
    const repository = new FakeRepository();
    const fetchImpl = vi.fn<typeof fetch>(async () => gemini({ messages: ["Ye Rs 5000 ka hai"], handoff: { requested: true, reason: "Complaint about a late parcel" } }));
    const response = await processInboundMessage(message("mera parcel abhi tak nahi aya, bohat bura hai"), deps(repository, { agent: agentDeps(fetchImpl) }));
    const alert = response.actions.find((action) => action.recipientChatId === "923249469424@c.us");
    expect(alert?.type === "text" ? alert.text : "").toContain("Reason: Complaint about a late parcel");
    expect(repository.runs[0]?.errorCode).toBe("agent_fact_check");
  });

  it("hands a buyer to the team when the AI is down", async () => {
    const repository = new FakeRepository();
    const response = await processInboundMessage(message("ye kurta order karna hai"), deps(repository));
    const alert = response.actions.find((action) => action.recipientChatId === "923249469424@c.us");
    expect(alert?.type === "text" ? alert.text : "").toContain("Reason: Wants to order (AI unavailable)");
    expect(texts(response.actions)[0]).toMatch(/team/i);
  });
});

// Orders: the bot settles the item and size; the team takes every order in the chat.
const kurtaShown: StoredMessage[] = [{ id: "h1", direction: "outbound", source: "agent", contentType: "image", text: "*Ruby Kurta*", mediaPath: `products/${redKurta.id}/a.jpg`, occurredAt: "" }];
const support = "923249469424@c.us";
const toCustomer = (actions: OutboundAction[]) => actions.filter((action) => action.recipientChatId !== support);
const alertText = (actions: OutboundAction[]) => {
  const alert = actions.find((action) => action.recipientChatId === support);
  return alert?.type === "text" ? alert.text : "";
};
const overloaded = () => new Response(JSON.stringify({ error: { message: "overloaded" } }), { status: 503 });

describe("orders go to the team", () => {
  it("hands a buyer to the team with the item and size; the alert shows the product and its price", async () => {
    const repository = new FakeRepository();
    repository.history = kurtaShown;
    const bodies: string[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Ji zaroor! Team aap se isi chat mein order confirm karegi."], handoff: { requested: true, reason: "Wants to order: Ruby Kurta, size S" } });
    });
    const response = await processInboundMessage(message("S wala le lunga, COD hai?", { phoneNumber: "923001234567", displayName: "Faizan" }), deps(repository, { agent: agentDeps(fetchImpl) }));

    const body = JSON.parse(bodies[0]!);
    expect(body.systemInstruction.parts[0].text).toContain('reason "Wants to order: <item>, size <X>"');
    expect(body.systemInstruction.parts[0].text).toContain("Never say an order is booked, placed or confirmed.");
    expect(body.generationConfig.responseJsonSchema.required).toEqual(["language", "tool_calls", "messages", "show_products", "handoff", "customer"]);
    expect(texts(toCustomer(response.actions))).toEqual(["Ji zaroor! Team aap se isi chat mein order confirm karegi.\n\n✅ *Ruby Kurta (red)*: S size stock mein hai.", "*Order status*: request team ke paas hai ✅ confirm hona baqi ⏳"]);
    expect(alertText(response.actions)).toBe(
      [
        "A customer needs you",
        "Name: Faizan",
        "WhatsApp: +923001234567 (https://wa.me/923001234567)",
        "Reason: Wants to order: Ruby Kurta, size S",
        `Product: Ruby Kurta (${redKurta.sku}), Rs 3,200`,
        "In stock: 1 in size S",
        'Message: "S wala le lunga, COD hai?"',
        "The bot keeps helping until you reply in that chat; once you reply it steps back. Resume it from the admin when done.",
      ].join("\n"),
    );
    expect(repository.handoffs).toEqual([[redKurta.id]]);
    expect(repository.pendingMarked).toBe(1);
    expect(repository.runs[0]?.outcome).toBe("handoff");
  });

  it("names the product the reason is about, even when another card went out this turn", async () => {
    const repository = new FakeRepository();
    repository.history = kurtaShown;
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      const context = JSON.parse(String(init?.body)).contents[0].parts[0].text as string;
      const green = context.match(/\[(P\d+)\] Emerald Lawn Kurta/)![1]!;
      return gemini({ messages: ["Ji! Team aap se isi chat mein order confirm karegi. Ye green wala bhi dekhein 👇"], show_products: [green], handoff: { requested: true, reason: "Wants to order: Ruby Kurta, size S" } });
    });
    const response = await processInboundMessage(message("S wala le lunga, aur green kurta bhi dikhao"), deps(repository, { agent: agentDeps(fetchImpl) }));
    // The green kurta (no photo) went out as a text card, named with its colour.
    expect(texts(toCustomer(response.actions)).join("\n")).toContain("*Emerald Lawn Kurta (green)*");
    // A turn that hands the customer to the team gets no suggestions.
    expect(texts(toCustomer(response.actions)).join("\n")).not.toContain("pasand aa sakte");
    expect(alertText(response.actions)).toContain(`Product: Ruby Kurta (${redKurta.sku}), Rs 3,200`);
    expect(repository.handoffs[0]?.[0]).toBe(redKurta.id);
  });

  it("without the AI, hands a buyer to the team and says the team will confirm the order in this chat", async () => {
    const repository = new FakeRepository();
    repository.history = kurtaShown;
    const fetchImpl = vi.fn<typeof fetch>(async () => overloaded());
    const response = await processInboundMessage(message("S wala le lunga, COD hai?"), deps(repository, { agent: agentDeps(fetchImpl) }));
    const [answer, ...more] = texts(toCustomer(response.actions));
    expect(answer).toContain("maine team ko bata diya hai, wo jald isi chat mein aap se order confirm kar lenge.");
    expect(answer).toContain("✅ *Ruby Kurta (red)*: S size stock mein hai.");
    expect(more).toEqual(["*Order status*: request team ke paas hai ✅ confirm hona baqi ⏳"]);
    expect(alertText(response.actions)).toContain("Reason: Wants to order");
    // The product under discussion, from the chat.
    expect(alertText(response.actions)).toContain(`Product: Ruby Kurta (${redKurta.sku}), Rs 3,200`);
    expect(repository.handoffs).toHaveLength(1);
    expect(repository.runs[0]).toMatchObject({ outcome: "handoff", errorCode: "agent_http_503" });
  });

  it("hands over an order that says it all by itself, whether the AI is up or not", async () => {
    const repository = new FakeRepository();
    repository.history = kurtaShown;
    const fetchImpl = vi.fn<typeof fetch>(async () => overloaded());
    const response = await processInboundMessage(message("S wala le lunga"), deps(repository, { agent: agentDeps(fetchImpl) }));
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(texts(toCustomer(response.actions))).toEqual([
      `Aap ki order request mil gayi 👍\n\n*Ruby Kurta (red)* (${redKurta.sku})\nSize: S\nQeemat: Rs 3,200\n✅ S size stock mein hai\n\n*Order status*\n✅ Request team ko mil gayi\n⏳ Ab team isi chat mein aap se confirm karegi\n\nAap ko ab kuch aur nahi karna. Kuch badalna ya add karna ho to yahin likh dein.`,
    ]);
    expect(alertText(response.actions)).toMatch(/^New order request from the chat\n/);
    expect(alertText(response.actions)).toContain(`Reason: Wants to order: Ruby Kurta (red), size S\nProduct: Ruby Kurta (${redKurta.sku}), Rs 3,200\n`);
    expect(repository.handoffs).toEqual([[redKurta.id]]);
    expect(repository.pendingMarked).toBe(1);
    expect(repository.runs[0]?.outcome).toBe("handoff");
  });

  it("lists every piece an order may be about, never one picked for them", async () => {
    const shown = (product: CatalogItem): StoredMessage => ({ id: product.id, direction: "outbound", source: "agent", contentType: "text", text: `*${product.name}*\nQeemat: Rs 1`, mediaPath: null, occurredAt: "" });
    const order = async (text: string, fetchImpl?: typeof fetch) => {
      const repository = new FakeRepository();
      repository.history = [shown(greenKurta), shown(redKurta), shown(blueShirt)];
      const response = await processInboundMessage(message(text), deps(repository, fetchImpl ? { agent: agentDeps(fetchImpl) } : {}));
      return { alert: alertText(response.actions), ids: repository.handoffs[0] };
    };
    const green = `Emerald Lawn Kurta (${greenKurta.sku}), Rs 4,500`;
    const red = `Ruby Kurta (${redKurta.sku}), Rs 3,200`;
    const blue = `Oxford Shirt (${blueShirt.sku}), Rs 2,800`;
    // Without the AI: the cards they answered, in the order they came.
    const vague = await order("ye wali final kar dein");
    expect(vague.alert).toContain(`They were just shown:\n1. ${green}, 3 in stock\n2. ${red}, 1 in stock\n3. ${blue}, 3 in stock\nMessage: "ye wali final kar dein"`);
    expect(vague.ids).toEqual([greenKurta.id, redKurta.id, blueShirt.id]);
    // By place or price: that one.
    for (const [text, piece] of [["pehli wali order kar dein", green], ["doosri wali final kar dein", red], ["last wali final kar dein", blue], ["2 number wali order kar dein", red], ["2,800 wali order kar dein", blue], ["دوسری والی آرڈر کر دیں", red]] as const) {
      expect((await order(text)).alert, text).toContain(`\nProduct: ${piece}\n`);
    }
    expect((await order("pehli aur teesri wali order kar dein")).alert).toContain(`They were just shown:\n1. ${green}, 3 in stock\n2. ${blue}, 3 in stock\nMessage`);
    expect((await order("pehli baar order kar raha hoon, ye final kar dein")).alert).toContain(`3. ${blue}`);
    // Their words fit some of them, or one.
    expect((await order("kurta final kar dein")).alert).toContain(`They were just shown:\n1. ${green}, 3 in stock\n2. ${red}, 1 in stock\nMessage`);
    expect((await order("kurta aur shirt dono final kar dein")).alert).toContain(`3. ${blue}`);
    expect((await order("ruby wala order kar dein")).alert).toContain(`\nProduct: ${red}\n`);
    // One they name that wasn't on the cards, from the website or a list.
    const elsewhere = new FakeRepository();
    elsewhere.history = [shown(greenKurta), shown(blueShirt)];
    expect(alertText((await processInboundMessage(message("ruby wala order kar dein"), deps(elsewhere))).actions)).toContain(`\nProduct: ${red}\n`);
    // The model named two.
    const both = await order("ruby kurta aur oxford shirt dono M mein bhej dein", async () => gemini({ messages: ["Ji, team confirm karegi."], handoff: { requested: true, reason: "Wants to order: Oxford Shirt, size M and Ruby Kurta, size M" } }));
    expect(both.alert).toContain(`Products:\n1. ${blue}, size M, 3 in stock\n2. ${red}, 1 in stock (size M is not in stock by our records)\n`);
    expect(both.ids?.slice(0, 2)).toEqual([blueShirt.id, redKurta.id]);
  });

  it("without the AI, hands a question about a placed order to the team", async () => {
    const repository = new FakeRepository();
    const response = await processInboundMessage(message("mera order kahan hai?"), deps(repository));
    expect(texts(toCustomer(response.actions))).toEqual(["Main orders khud nahi dekh sakta, is liye team ko bata diya hai — wo check karke jald isi chat mein batayenge."]);
    expect(alertText(response.actions)).toContain("Reason: Asks about their order (AI unavailable)");
    expect(repository.handoffs).toHaveLength(1);
    expect(repository.pendingMarked).toBe(1);
  });

  it("lets the model repeat an order number the customer wrote while the team checks it", async () => {
    const repository = new FakeRepository();
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      gemini({ messages: ["Order #1024 ke baare mein team check karke isi chat mein batayegi."], handoff: { requested: true, reason: "Asks about their order #1024" } }),
    );
    const response = await processInboundMessage(message("order #1024 kab aayega?"), deps(repository, { agent: agentDeps(fetchImpl) }));
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(texts(toCustomer(response.actions))).toEqual(["Order #1024 ke baare mein team check karke isi chat mein batayegi."]);
    expect(alertText(response.actions)).toContain("Reason: Asks about their order #1024");
  });

  it("sends the model back when it says an order went through, and uses the rewrite", async () => {
    const repository = new FakeRepository();
    repository.history = kurtaShown;
    const bodies: string[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return bodies.length === 1
        ? gemini({ messages: ["Aap ka order confirm ho gaya ✅"], handoff: { requested: true, reason: "Wants to order: Ruby Kurta, size S" } })
        : gemini({ messages: ["Ji zaroor! Team aap se isi chat mein order confirm karegi."], handoff: { requested: true, reason: "Wants to order: Ruby Kurta, size S" } });
    });
    const response = await processInboundMessage(message("S wala order kar do, COD hai?"), deps(repository, { agent: agentDeps(fetchImpl) }));
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toContain("don't say an order is placed, booked or confirmed");
    expect(texts(toCustomer(response.actions))[0]).toBe("Ji zaroor! Team aap se isi chat mein order confirm karegi.\n\n✅ *Ruby Kurta (red)*: S size stock mein hai.");
    expect(alertText(response.actions)).toContain("Reason: Wants to order: Ruby Kurta, size S");
  });

  it("never sends a reply saying an order went through, and the buyer still reaches the team", async () => {
    const repository = new FakeRepository();
    repository.history = kurtaShown;
    const fetchImpl = vi.fn<typeof fetch>(async () => gemini({ messages: ["Done! Aapka order confirm hai ✅"], handoff: { requested: true, reason: "Wants to order: Ruby Kurta, size S" } }));
    const response = await processInboundMessage(message("ok S size"), deps(repository, { agent: agentDeps(fetchImpl) }));
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(repository.runs[0]?.errorCode).toBe("agent_fact_check");
    const replies = texts(toCustomer(response.actions));
    expect(replies.join("\n")).not.toMatch(/confirm hai/);
    // The rules reply says the team is coming, since the model's handoff still goes out.
    expect(replies[0]).toMatch(/team/i);
    expect(alertText(response.actions)).toContain("Reason: Wants to order: Ruby Kurta, size S");
    expect(alertText(response.actions)).toContain(`Product: Ruby Kurta (${redKurta.sku}), Rs 3,200`);
  });

  it("tells the model the delivery charge set in Shop info", async () => {
    const repository = new FakeRepository();
    const fetchImpl = vi.fn<typeof fetch>(async () => gemini({ messages: ["Ji!"] }));
    const shop = { ...DEFAULT_SHOP_SETTINGS, deliveryFeePkr: 200, freeDeliveryFromPkr: 5000 };
    await processInboundMessage(message("delivery charges kitne hain?"), deps(repository, { shop, agent: agentDeps(fetchImpl) }));
    const context = JSON.parse(String(fetchImpl.mock.calls[0]![1]?.body)).contents[0].parts[0].text as string;
    expect(context).toContain("Delivery charge: Rs 200, free from Rs 5,000");
  });
});

describe("wantsToOrder", () => {
  it.each(["ok ye final kar dein", "final krdo bhai", "ye wali pack kar dein", "leni hy ye", "book kar do", "order karna hai"])("hears a buyer in %j", (text) => {
    expect(wantsToOrder(text)).toBe(true);
  });
  it.each(["final price kya hai?", "backpack hai?", "facebook pe dekha tha", "L size hai?"])("not in %j", (text) => {
    expect(wantsToOrder(text)).toBe(false);
  });
});

describe("withoutOrderWords", () => {
  it.each([
    ["L order kar dein", "L"], ["ye le lunga", "ye"], ["511 wali final krdo", "511 wali"], ["order karna hai red kurta", "red kurta"], ["leni hy ye", "ye"],
    ["Le Printemps Polo order", "Le Printemps Polo"], ["pack of 3 socks", "pack of 3 socks"], ["backpack lena hai", "backpack"], ["final price?", "final price?"],
  ])("%j → %j", (text, rest) => {
    expect(withoutOrderWords(text).replace(/^hai\s+/, "")).toBe(rest);
  });
});

describe("asksAboutOrder", () => {
  it("knows a question about an order's status", () => {
    for (const text of ["mera order kahan hai?", "Order status?", "where is my order", "track my parcel", "میرا آرڈر کہاں ہے", "order kab aayega", "parcel abhi tak nahi aaya", "maine order kiya tha, kab tak aayega?"]) {
      expect(asksAboutOrder(text), text).toBe(true);
    }
  });

  it("isn't fooled by wanting to order", () => {
    for (const text of ["order karna hai", "L size order kar do", "delivery charges kitne hain?", "hi", "L size order karna hai, delivery kab tak hogi?", "I want to order this, when will it be delivered?"]) {
      expect(asksAboutOrder(text), text).toBe(false);
    }
  });
});

describe("speaksOfPlacedOrder", () => {
  it.each([
    "mera order kahan hai?", "where is my order", "order confirm ho gaya?", "order bhej diya?", "mera order M size ka hai na?", "mera order confirm kar dein", "please confirm my order", "kal order kiya tha",
    "maine order kar diya hai", "order cancel kar dein", "order galat aya hai", "order ka kya bana?", "tracking id bhej dein", "میرا آرڈر کنفرم ہو گیا؟",
  ])("in %j", (text) => {
    expect(speaksOfPlacedOrder(text)).toBe(true);
  });
  it.each([
    "order karna hai", "M order kar dein", "mera size L hai, order kar dein", "mere liye L order", "order", "order karun to kab tak milega?", "if I order today, when will it arrive?", "can I order it in L?",
    "is this available for order?", "aik aur order", "M size hai?", "آرڈر کریں تو کب ملے گا؟",
  ])("not in %j", (text) => {
    expect(speaksOfPlacedOrder(text)).toBe(false);
  });
  it("takes more for being about one that is known, but not a new wish", () => {
    for (const text of ["bhai order?", "size change karna hai"]) expect([text, speaksOfPlacedOrder(text), speaksOfPlacedOrder(text, true)]).toEqual([text, false, true]);
    for (const text of ["aik aur order kar dein", "L bhi order karna hai", "L size hai?"]) expect(speaksOfPlacedOrder(text, true), text).toBe(false);
  });
});

describe("meaning-based search", () => {
  const embedding = () => new Response(JSON.stringify({ embedding: { values: Array.from({ length: 768 }, () => 0.01) } }), { status: 200 });

  it("shows a clear best match for an unknown word even without the AI", async () => {
    const repository = new FakeRepository();
    repository.semantic = [{ id: greenKurta.id, similarity: 0.71 }];
    const embed = vi.fn<typeof fetch>(async () => embedding());
    const response = await processInboundMessage(message("pishwas dikhao"), deps(repository, { embeddings: { apiKey: ["e".repeat(30)], model: "embed", fetchImpl: embed } }));
    expect(embed).toHaveBeenCalledOnce();
    expect(texts(response.actions)[0]).toMatch(/^Shayad aap ye dhoond rahe hain 👇\n\n\*Emerald Lawn Kurta \(green\)\*\n/);
    expect(repository.runs[0]?.diagnostics).toMatchObject({ semantic: { query: "pishwas dikhao", hits: ["Emerald Lawn Kurta 0.71"] } });
  });

  it("gives the model meaning matches as guesses, and skips the search when keywords were enough", async () => {
    const repository = new FakeRepository();
    repository.semantic = [{ id: greenKurta.id, similarity: 0.62 }];
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Ye dekhein 👇"], show_products: ["P1"] });
    });
    const embed = vi.fn<typeof fetch>(async () => embedding());
    const embeddings = { apiKey: ["e".repeat(30)], model: "embed", fetchImpl: embed };
    await processInboundMessage(message("pishwas hai?"), deps(repository, { agent: agentDeps(agentFetch), embeddings }));
    expect(bodies[0]).toContain("Similar in meaning (guesses for words the search didn");
    expect(bodies[0]).toContain("Emerald Lawn Kurta");
    // "red kurta" is fully understood by the keyword search: no embedding call.
    await processInboundMessage(message("red kurta hai?"), deps(repository, { agent: agentDeps(agentFetch), embeddings }));
    expect(embed).toHaveBeenCalledOnce();
  });
});

describe("photo search", () => {
  const embedding = () => new Response(JSON.stringify({ embedding: { values: Array.from({ length: 768 }, () => 0.01) } }), { status: 200 });
  const photoMessage = (caption = "ye available hai?") =>
    message(caption, { type: "image", media: { objectPath: `messages/${"a".repeat(24)}/${"b".repeat(32)}.jpg`, mimeType: "image/jpeg", sizeBytes: 2048 } });
  const photoDeps = (repository: FakeRepository, embed: typeof fetch, extra: Partial<OrchestratorDependencies> = {}) =>
    deps(repository, {
      loadImage: async () => ({ base64: "Q1VTVE9NRVI=", mimeType: "image/jpeg" }),
      photoSearch: { apiKey: ["e".repeat(30)], model: "gemini-embedding-2", fetchImpl: embed },
      loadProductImage: vi.fn(async () => ({ base64: "U0hPUA==", mimeType: "image/jpeg" })),
      ...extra,
    });
  const kurtaPhoto = "products/22222222-2222-4222-8222-222222222222/a.jpg";

  it("shows the model the products the photo looks like, with their shop photos to compare", async () => {
    const repository = new FakeRepository();
    repository.photo = [{ id: redKurta.id, similarity: 0.72, imagePath: kurtaPhoto }];
    const embed = vi.fn<typeof fetch>(async () => embedding());
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Ji, ye wahi hai 👇"], show_products: ["P1"] });
    });
    const dependencies = photoDeps(repository, embed, { agent: agentDeps(agentFetch) });
    const response = await processInboundMessage(photoMessage(), dependencies);

    // The customer's photo is embedded on its own and matched against the shop's photos.
    expect(JSON.parse(String(embed.mock.calls[0]![1]?.body)).content.parts).toEqual([{ inline_data: { mime_type: "image/jpeg", data: "Q1VTVE9NRVI=" } }]);
    expect(repository.photoQueries).toEqual([{ count: 5, minSimilarity: 0.6 }]);
    expect(dependencies.loadProductImage).toHaveBeenCalledWith(kurtaPhoto);
    const parts = JSON.parse(bodies[0]!).contents[0].parts;
    expect(parts[0].text).toMatch(/Looks like the customer's photo \(image similarity, best first — guesses: compare before saying it's the same\):\n\[P1\] Ruby Kurta/);
    expect(parts[0].text).toContain("The shop photos after it show [P1], to compare with it.");
    expect(parts.slice(1)).toEqual([
      { text: "Customer's photo:" },
      { inline_data: { mime_type: "image/jpeg", data: "Q1VTVE9NRVI=" } },
      { text: "Shop photo of [P1]:" },
      { inline_data: { mime_type: "image/jpeg", data: "U0hPUA==" } },
    ]);
    expect(JSON.parse(bodies[0]!).systemInstruction.parts[0].text).toContain("Never say it's the same item unless it clearly looks the same");
    // The card, then a related piece.
    expect(response.actions.map((action) => action.type)).toEqual(["text", "image", "text"]);
    expect(texts(response.actions)[1]).toBe("Ye bhi pasand aa sakte hain:\n• Emerald Lawn Kurta (green) – Rs 4,500");
    expect(repository.runs[0]?.diagnostics).toMatchObject({ photo: { hits: ["Ruby Kurta (red) 0.72"], compared: 1 } });
    expect(repository.runs[0]?.promptVersion).toBe("agent-v25");
  });

  it("leaves the photo to the model alone when nothing looks like it", async () => {
    const repository = new FakeRepository();
    const embed = vi.fn<typeof fetch>(async () => embedding());
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Ye exact abhi nahi hai, rang bata dein?"] });
    });
    const dependencies = photoDeps(repository, embed, { agent: agentDeps(agentFetch) });
    await processInboundMessage(photoMessage(), dependencies);
    const parts = JSON.parse(bodies[0]!).contents[0].parts;
    expect(parts[0].text).not.toContain("Looks like the customer's photo");
    expect(parts[0].text).toContain("Describe what you see only to find similar products.");
    expect(parts.slice(1)).toEqual([{ inline_data: { mime_type: "image/jpeg", data: "Q1VTVE9NRVI=" } }]);
    expect(dependencies.loadProductImage).not.toHaveBeenCalled();
    expect(repository.runs[0]?.diagnostics).toMatchObject({ photo: { hits: [] } });
  });

  it("still answers when the photo can't be embedded", async () => {
    const repository = new FakeRepository();
    repository.photo = [{ id: redKurta.id, similarity: 0.95, imagePath: kurtaPhoto }];
    const embed = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ error: { message: "overloaded" } }), { status: 503 }));
    const agentFetch = vi.fn<typeof fetch>(async () => gemini({ messages: ["Kaunsa rang chahiye?"] }));
    const response = await processInboundMessage(photoMessage(), photoDeps(repository, embed, { agent: agentDeps(agentFetch) }));
    expect(texts(response.actions)).toEqual(["Kaunsa rang chahiye?"]);
    expect(repository.photoQueries).toEqual([]);
    expect(repository.runs[0]?.diagnostics).toMatchObject({ photo: { hits: [], error: "http_503" } });
  });

  it("without the AI, offers a near-identical match as a question", async () => {
    const repository = new FakeRepository();
    repository.photo = [
      { id: redKurta.id, similarity: 0.96, imagePath: kurtaPhoto },
      { id: greenKurta.id, similarity: 0.81, imagePath: null },
    ];
    const response = await processInboundMessage(photoMessage(), photoDeps(repository, vi.fn<typeof fetch>(async () => embedding())));
    expect(texts(response.actions)[0]).toBe("Kya ye wala hai? 👇");
    const cards = response.actions.filter((action) => action.type === "image");
    expect(cards).toHaveLength(1);
    expect(cards[0]?.type === "image" ? cards[0].caption : "").toContain("*Ruby Kurta (red)*");
  });

  it("without the AI, a merely similar photo gets the usual photo reply", async () => {
    const repository = new FakeRepository();
    repository.photo = [{ id: redKurta.id, similarity: 0.74, imagePath: kurtaPhoto }];
    const response = await processInboundMessage(photoMessage(), photoDeps(repository, vi.fn<typeof fetch>(async () => embedding())));
    expect(texts(response.actions)[0]).toMatch(/^Photo ka shukriya!/);
  });

  // A screenshot from one of the shop's videos, sent without a word.
  it("shows the closest pieces and asks the team, for a picture that nothing recognises", async () => {
    const repository = new FakeRepository([blueShirt, { ...redKurta, sku: "RK-01" }, greenKurta]);
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      // The model says too much, and doesn't call the team.
      return gemini({ language: "en", picture: { shows: "green kurta", text: written }, messages: ["Yes, we have this green kurta 👇", "What size do you need?"], show_products: ["P1"] });
    });
    let written = "New stock";
    const response = await processInboundMessage(photoMessage(""), photoDeps(repository, vi.fn<typeof fetch>(async () => embedding()), { agent: agentDeps(agentFetch) }));
    const context = JSON.parse(bodies[0]!).contents[0].parts[0].text as string;
    expect(JSON.parse(bodies[0]!).generationConfig.responseJsonSchema.required[0]).toBe("picture");
    expect(context).toContain("They sent a picture and wrote nothing with it");
    expect(context).toContain("No shop photo shows it, so you can't tell which of the shop's pieces it is");
    expect(texts(toCustomer(response.actions))[0]).toMatch(/^These are the closest I have 👇/);
    expect(texts(toCustomer(response.actions)).at(-1)).toBe("What size do you need? I've asked our team which piece it is. They'll tell you here in this chat shortly, with its price and sizes.");
    expect(alertText(response.actions)).toContain('Reason: Sent a picture, which piece is it? green kurta (written in it: "New stock")');
    expect(alertText(response.actions)).toContain("Their picture: in the chat on the bot's phone, or in the admin under Conversations.");
    expect(repository.handoffs).toHaveLength(1);

    // Its name in the picture tells which piece it is.
    written = "Oxford Shirt, Ruby Kurta, Emerald Lawn Kurta";
    const readable = await processInboundMessage(photoMessage(""), photoDeps(new FakeRepository(), vi.fn<typeof fetch>(async () => embedding()), { agent: agentDeps(agentFetch) }));
    expect(texts(readable.actions)[0]).toMatch(/^Yes, we have this green kurta 👇/);
    expect(alertText(readable.actions)).toBe("");

    // With a shop photo to compare, it may recognise the piece; with its code under the picture, there's nothing to tell.
    repository.photo = [{ id: redKurta.id, similarity: 0.72, imagePath: kurtaPhoto }];
    for (const [caption, expected] of [["", /Only when the shop photo of P1 shows the very same piece/], ["RK-01 hai?", null]] as const) {
      bodies.length = 0;
      await processInboundMessage(photoMessage(caption), photoDeps(repository, vi.fn<typeof fetch>(async () => embedding()), { agent: agentDeps(agentFetch) }));
      if (expected) expect(bodies[0]).toMatch(expected);
      else expect(bodies[0]).not.toContain("They sent a picture");
    }
  });

  it("hears an order out while the team still looks at a picture, and calls it again only for that", async () => {
    const repository = new FakeRepository();
    repository.history = kurtaShown;
    repository.state = "handoff_requested";
    const now = new Date().toISOString();
    repository.openHandoffInfo = { requestedAt: now, notificationError: null, reason: "Sent a picture, which piece is it? A red kurta" };
    const bodies: string[] = [];
    const answers = (payload: Record<string, unknown>) =>
      agentDeps(
        vi.fn<typeof fetch>(async (_url, init) => {
          bodies.push(String(init?.body));
          return gemini(payload);
        }),
      );
    // Another picture: the team has the chat open already.
    const asks = { requested: true, reason: "Sent a picture, which piece is it? A blue shirt" };
    const second = await processInboundMessage(photoMessage(""), photoDeps(repository, vi.fn<typeof fetch>(async () => embedding()), { agent: answers({ picture: { shows: "blue shirt", text: "" }, messages: ["Achi shirt hai!"], handoff: asks }) }));
    expect(texts(second.actions)).toEqual(["Achi shirt hai! Hamari team ye picture bhi dekh legi aur isi chat mein bata degi."]);
    expect(texts((await processInboundMessage(photoMessage(""), photoDeps(repository, vi.fn<typeof fetch>(async () => embedding())))).actions)).toEqual(["Thanks for the photo! Our team will look at this picture too and tell you here in this chat."]);
    expect(bodies[0]).toContain("The team was already asked for this customer (\\\"Sent a picture, which piece is it? A red kurta\\\")");
    expect(alertText(second.actions)).toBe("");
    // The order is news to it.
    const order = { messages: ["Ji! Team isi chat mein order confirm karegi."], handoff: { requested: true, reason: "Wants to order: Ruby Kurta, size S" } };
    for (const wants of [message("ye wala S mein order karna hai"), message("ye wala S mein order karna hai, COD hai?")]) {
      repository.openHandoffInfo = { requestedAt: now, notificationError: null, reason: "Sent a picture, which piece is it? A red kurta" };
      expect(alertText((await processInboundMessage(wants, deps(repository, { agent: answers(order) }))).actions)).toMatch(/Reason: Wants to order: Ruby Kurta(?: \(red\))?, size S\n/);
      expect(alertText((await processInboundMessage(wants, deps(repository))).actions)).toContain("Reason: Wants to order");
      // Once it has that order, it isn't called again.
      repository.openHandoffInfo = { requestedAt: now, notificationError: null, reason: "Wants to order: Ruby Kurta, size S" };
      expect(alertText((await processInboundMessage(wants, deps(repository, { agent: answers(order) }))).actions)).toBe("");
    }
  });

  it("without the AI, asks the team which piece the picture shows", async () => {
    const repository = new FakeRepository();
    const embed = vi.fn<typeof fetch>(async () => embedding());
    const bare = await processInboundMessage(photoMessage(""), photoDeps(repository, embed));
    expect(texts(toCustomer(bare.actions))).toEqual(["Thanks for the photo! I've asked our team which piece it is. They'll tell you here in this chat shortly, with its price and sizes."]);
    expect(alertText(bare.actions)).toContain("Reason: Sent a picture, which piece is it? (AI unavailable)");
    // What the caption names is shown as well.
    const named = await processInboundMessage(photoMessage("green kurta hai?"), photoDeps(new FakeRepository(), embed));
    expect(texts(toCustomer(named.actions)).join("\n")).toMatch(/^Is se milte julte ye hain 👇\s+\*Emerald Lawn Kurta \(green\)\*[\s\S]*\nMaine team se pooch liya hai/);
    // Asked for a person, that is what the team hears.
    expect(alertText((await processInboundMessage(photoMessage("kisi insaan se baat karni hai"), photoDeps(new FakeRepository(), embed))).actions)).toContain("Reason: Customer asked for a person");
  });

  it("doesn't embed photos while the catalog has none to match", async () => {
    const repository = new FakeRepository([blueShirt, greenKurta]);
    const embed = vi.fn<typeof fetch>(async () => embedding());
    await processInboundMessage(photoMessage(), photoDeps(repository, embed));
    expect(embed).not.toHaveBeenCalled();
    expect(repository.runs[0]?.diagnostics).not.toHaveProperty("photo");
  });
});

describe("late replies", () => {
  // Re-delivered after the gateway was down: written two hours before this turn runs.
  const lateMessage = (text: string) => message(text, { occurredAt: "2026-09-28T14:00:00.000Z" });

  it("asks the model to open with an apology for the wait", async () => {
    const repository = new FakeRepository();
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Maazrat, der se jawab de raha hoon! Ji bataen?"] });
    });
    await processInboundMessage(lateMessage("red kurta hai?"), deps(repository, { agent: agentDeps(agentFetch) }));
    expect(JSON.parse(bodies[0]!).contents[0].parts[0].text).toContain(
      "SYSTEM NOTE: They sent this about 2 hours ago and are only now getting an answer (the assistant was offline): start your first message with a short apology for the late reply, in their language.",
    );
    expect(repository.runs[0]?.diagnostics).toMatchObject({ lateMinutes: 120 });
  });

  it("apologises once per backlog, and not for a fresh message", async () => {
    const repository = new FakeRepository();
    // The bot already answered (and apologised to) an earlier message of the same backlog.
    repository.history = [{ id: "h1", direction: "outbound", source: "agent", contentType: "text", text: "Sorry for the late reply!", mediaPath: null, occurredAt: "2026-09-28T15:59:00Z" }];
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Ji bataen?"] });
    });
    await processInboundMessage(lateMessage("aur?"), deps(repository, { agent: agentDeps(agentFetch) }));
    await processInboundMessage(message("aur?"), deps(new FakeRepository(), { agent: agentDeps(agentFetch) }));
    expect(bodies).toHaveLength(2);
    expect(bodies.every((body) => !body.includes("apology for the late reply"))).toBe(true);
  });

  it("has the rules apologise too when their size is about several cards", async () => {
    const repository = new FakeRepository();
    const card = (product: CatalogItem, time: string): StoredMessage => ({ id: product.id, direction: "outbound", source: "agent", contentType: "text", text: `*${product.name}*\nQeemat: Rs 1`, mediaPath: null, occurredAt: `2026-09-28T13:5${time}:00Z` });
    repository.history = [card(greenKurta, "8"), card(blueShirt, "9")];
    const response = await processInboundMessage(lateMessage("M"), deps(repository, { siteUrl: "https://huzaifa.pk" }));
    expect(texts(response.actions)[0]).toMatch(/^(?:Maazrat|Sorry)[^\n]*(?:apne size|in your size)[^\n]*:\n• \*Emerald Lawn Kurta/);
  });

  it("has the rules apologise too when the AI is down", async () => {
    const response = await processInboundMessage(lateMessage("Salam"), deps(new FakeRepository()));
    expect(texts(response.actions)[0]).toMatch(/^Maazrat, jawab mein der ho gayi\. Walaikum assalam!/);
  });
});

describe("repeated product cards (from a real chat)", () => {
  // The customer saw the Emerald kurta (no photo, so a text card) in the last reply and said they don't want it.
  const sawEmerald: StoredMessage[] = [
    { id: "h1", direction: "inbound", source: "customer", contentType: "text", text: "dark colour kurta", mediaPath: null, occurredAt: "2026-09-28T15:58:00Z" },
    { id: "h2", direction: "outbound", source: "agent", contentType: "text", text: "Ye dekhein 👇", mediaPath: null, occurredAt: "2026-09-28T15:58:10Z" },
    { id: "h3", direction: "outbound", source: "agent", contentType: "text", text: "*Emerald Lawn Kurta*\nQeemat: Rs 4,500\nSizes: S", mediaPath: null, occurredAt: "2026-09-28T15:58:11Z" },
  ];

  it("tells the model the card was just sent and drops it when the model sends it again unasked", async () => {
    const repository = new FakeRepository();
    repository.history = sawEmerald;
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Koi baat nahi! Ye green wala hi hai abhi 👇", "Kaunsa colour chahiye?"], show_products: ["P1"] });
    });
    const response = await processInboundMessage(message("nai chaiye ye wala"), deps(repository, { agent: agentDeps(agentFetch) }));
    // A card from before colours were added to captions ("*Emerald Lawn Kurta*") is still recognised.
    expect(JSON.parse(bodies[0]!).contents[0].parts[0].text).toContain("Emerald Lawn Kurta (green) — kurta, green, lawn — Rs 4,500 — in stock: M [no photo] — card just sent");
    expect(texts(response.actions)).toEqual(["Koi baat nahi! Ye green wala hi hai abhi", "Kaunsa colour chahiye?"]);
  });

  it("sends it again when the customer asks for the price", async () => {
    const repository = new FakeRepository();
    repository.history = sawEmerald;
    const agentFetch = vi.fn<typeof fetch>(async () => gemini({ messages: ["Ye rahi details 👇"], show_products: ["P1"] }));
    const response = await processInboundMessage(message("iski price dobara batao"), deps(repository, { agent: agentDeps(agentFetch) }));
    // A card sent again brings no suggestions.
    expect(texts(response.actions)).toEqual(["Ye rahi details 👇\n\n*Emerald Lawn Kurta (green)*\nQeemat: Rs 4,500\nSizes: M"]);
  });
});

// ---- The catalog website, product codes, colours of one design and suggestions.

const site = "https://huzaifa.pk";
const trouser = (id: string, sku: string, color: string) =>
  product({ id, sku, name: "Cambric Straight Trouser", category: "trouser", color, material: "cambric", pricePkr: 2450, imagePaths: [`products/${id}/a.jpg`] });
const blackTrouser = trouser("55555555-5555-4555-8555-555555555555", "HZ602-BLA", "Black");
const ivoryTrouser = trouser("66666666-6666-4666-8666-666666666666", "HZ602-IVO", "Ivory");
const whiteTrouser = trouser("77777777-7777-4777-8777-777777777777", "HZ602-WHI", "White");
const lawnKurta = product({
  id: "88888888-8888-4888-8888-888888888888",
  sku: "HZ101-MAR",
  name: "Booti Lawn Kurta",
  category: "kurta",
  color: "Maroon",
  material: "lawn",
  pricePkr: 3450,
  imagePaths: ["products/88888888-8888-4888-8888-888888888888/a.jpg"],
});
const abaya = product({ id: "99999999-9999-4999-8999-999999999999", name: "Black Abaya", category: "abaya", color: "black", imagePaths: ["products/99999999-9999-4999-8999-999999999999/a.jpg"] });
const shopCatalog = [blackTrouser, ivoryTrouser, whiteTrouser, lawnKurta, blueShirt, redKurta, greenKurta];
const captionsOf = (actions: OutboundAction[]) => actions.flatMap((action) => (action.type === "image" ? [action.caption ?? ""] : []));
const contextOf = (body: string) => JSON.parse(body).contents[0].parts[0].text as string;
const systemOf = (body: string) => JSON.parse(body).systemInstruction.parts[0].text as string;
const chatButton = `Assalam o Alaikum, I have a question about Booti Lawn Kurta (Maroon), code HZ101-MAR. ${site}/product/hz101-mar`;

describe("the website's chat button and product codes", () => {
  it("without the AI, shows exactly the coded product, its page, related pieces and the category", async () => {
    const repository = new FakeRepository(shopCatalog);
    const remember = vi.spyOn(repository, "rememberProduct");
    const response = await processInboundMessage(message(chatButton), deps(repository, { siteUrl: `${site}/` }));
    expect(response.actions.map((action) => action.type)).toEqual(["text", "image", "text", "text"]);
    expect(captionsOf(response.actions)).toEqual([`*Booti Lawn Kurta (Maroon)*\nPrice: Rs 3,450\nSizes: M\nPick your size and order: ${site}/product/hz101-mar`]);
    expect(texts(response.actions)).toEqual([
      "Here it is 👇",
      [
        "Goes well with it:",
        `• Cambric Straight Trouser (Black) – Rs 2,450 – ${site}/product/hz602-bla`,
        `Browse the Kurta collection: ${site}/?category=kurta`,
      ].join("\n"),
      "Which size do you need?",
    ]);
    expect(repository.runs[0]?.diagnostics).toMatchObject({ codes: ["HZ101-MAR"], suggested: ["Cambric Straight Trouser (Black)"] });
    // The coded product is now the one under discussion ("M hai?" next is about it).
    expect(remember).toHaveBeenCalledWith("conversation-1", lawnKurta.id);
  });

  it("gives the model the coded product first, with the rule never to swap it", async () => {
    const repository = new FakeRepository(shopCatalog);
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Ji, ye raha 👇"], show_products: ["P1"] });
    });
    await processInboundMessage(message(chatButton), deps(repository, { agent: agentDeps(agentFetch), siteUrl: site }));
    expect(contextOf(bodies[0]!)).toContain(
      "Named by code in the new message (they mean exactly these pieces):\n[P1] Booti Lawn Kurta (Maroon) — kurta, Maroon, lawn — Rs 3,450 — in stock: M",
    );
    expect(systemOf(bodies[0]!)).toContain("never swap in a different product");
    expect(systemOf(bodies[0]!)).toContain("write {{catalog}}");
    expect(repository.runs[0]?.promptVersion).toBe("agent-v25");
  });

  it("treats an unknown code like any other words", async () => {
    const repository = new FakeRepository(shopCatalog);
    const response = await processInboundMessage(message("code HZ999-XYZ wala kurta hai?"), deps(repository));
    expect(repository.runs[0]?.diagnostics).not.toHaveProperty("codes");
    expect(texts(response.actions)[0]).toBe("Ji, ye dekhein 👇");
  });

  // A till's item number for a code (4500) is also a price a customer may write.
  const silk = product({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", sku: "4500", name: "Silk Kurta", category: "kurta", color: "gold", material: "silk", pricePkr: 9900 });

  it.each(["under 4500 kuch hai?", "4500 mein koi kurta mil jayega?", "mera budget 4500 hai"])("doesn't take a budget for an item number: %s", async (text) => {
    const repository = new FakeRepository([...shopCatalog, silk]);
    const response = await processInboundMessage(message(text), deps(repository));
    expect(repository.runs[0]?.diagnostics).not.toHaveProperty("codes");
    expect(texts(response.actions)[0]).not.toMatch(/^(Here it is|Ji, ye raha)/);
  });

  it("reads an item number sent on its own, or after code", async () => {
    for (const text of ["4500", "code 4500 hai?"]) {
      const repository = new FakeRepository([...shopCatalog, silk]);
      await processInboundMessage(message(text), deps(repository));
      expect(repository.runs[0]?.diagnostics, text).toMatchObject({ codes: ["4500"] });
    }
  });

  // The customer got the kurta's card, opened its page, and pressed the chat button there.
  const sawKurta: StoredMessage[] = [
    { id: "k1", direction: "inbound", source: "customer", contentType: "text", text: "maroon kurta?", mediaPath: null, occurredAt: "2026-09-28T15:58:00Z" },
    { id: "k2", direction: "outbound", source: "agent", contentType: "text", text: "Ji, ye dekhein 👇", mediaPath: null, occurredAt: "2026-09-28T15:58:10Z" },
    {
      id: "k3",
      direction: "outbound",
      source: "agent",
      contentType: "image",
      text: `*Booti Lawn Kurta (Maroon)*\nQeemat: Rs 3,450\nSizes: M\n${site}/product/hz101-mar`,
      mediaPath: lawnKurta.imagePaths[0]!,
      occurredAt: "2026-09-28T15:58:11Z",
    },
  ];
  const kurtaCaption = `*Booti Lawn Kurta (Maroon)*\nPrice: Rs 3,450\nSizes: M\nPick your size and order: ${site}/product/hz101-mar`;

  it("sends the coded product's card even when it just went out", async () => {
    const repository = new FakeRepository(shopCatalog);
    repository.history = sawKurta;
    const response = await processInboundMessage(message(chatButton), deps(repository, { siteUrl: site }));
    expect(texts(response.actions)).toEqual(["Here it is 👇", "Which size do you need?"]);
    expect(captionsOf(response.actions)).toEqual([kurtaCaption]);
    // The model shows it, as the prompt says.
    const ai = new FakeRepository(shopCatalog);
    ai.history = sawKurta;
    const agentFetch = vi.fn<typeof fetch>(async () => gemini({ language: "en", messages: ["Here it is 👇", "Which size do you need?"], show_products: ["P1"] }));
    const answered = await processInboundMessage(message(chatButton), deps(ai, { agent: agentDeps(agentFetch), siteUrl: site }));
    expect(texts(answered.actions)).toEqual(["Here it is 👇", "Which size do you need?"]);
    expect(captionsOf(answered.actions)).toEqual([kurtaCaption]);
  });

  it("cards each colour of a design the customer names by its code", async () => {
    const repository = new FakeRepository(shopCatalog);
    const response = await processInboundMessage(message("HZ602-BLA aur HZ602-IVO dono dikhao"), deps(repository));
    expect(captionsOf(response.actions)).toEqual([
      "*Cambric Straight Trouser (Black)*\nQeemat: Rs 2,450\nSizes: M\nAur colours: White",
      "*Cambric Straight Trouser (Ivory)*\nQeemat: Rs 2,450\nSizes: M",
    ]);
  });

  it("tells the model about the website only when its address is known", async () => {
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Ji!"] });
    });
    await processInboundMessage(message("salam"), deps(new FakeRepository(), { agent: agentDeps(agentFetch) }));
    expect(systemOf(bodies[0]!)).not.toMatch(/\{\{(?:catalog|order)/);
    expect(systemOf(bodies[0]!)).toContain("- Never type links or web addresses.");
  });
});

describe("links in replies", () => {
  it("turns {{catalog}} tags into the website's links, and leaves them out without the address", async () => {
    const reply = () => gemini({ messages: ["Ji zaroor! Kurtas yahan dekhein: {{catalog:kurtas}}", "Ya poora catalog: {{catalog}}"] });
    const withSite = await processInboundMessage(message("website ka link bhej do"), deps(new FakeRepository(), { agent: agentDeps(vi.fn<typeof fetch>(async () => reply())), siteUrl: site }));
    expect(texts(withSite.actions)).toEqual([`Ji zaroor! Kurtas yahan dekhein: ${site}/?category=kurta`, `Ya poora catalog: ${site}/`]);
    const without = await processInboundMessage(message("website ka link bhej do"), deps(new FakeRepository(), { agent: agentDeps(vi.fn<typeof fetch>(async () => reply())) }));
    expect(texts(without.actions)).toEqual(["Ji zaroor!"]);
  });

  it("sends the model back when it types a link, and uses the rewrite with a tag", async () => {
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return bodies.length === 1 ? gemini({ messages: ["Hamari website: https://huzaifa-collection.pk"] }) : gemini({ messages: ["Hamari website: {{catalog}}"] });
    });
    const response = await processInboundMessage(message("website ka link?"), deps(new FakeRepository(), { agent: agentDeps(agentFetch), siteUrl: site }));
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toContain("{{catalog}} for the website");
    expect(texts(response.actions)).toEqual([`Hamari website: ${site}/`]);
  });

  it("without the AI, answers a request for the website with the catalog link", async () => {
    const response = await processInboundMessage(message("website ka link bhej do"), deps(new FakeRepository(), { siteUrl: site }));
    expect(texts(response.actions)).toEqual([`Ye hamara catalog hai: ${site}/`, "Jo pasand aaye bata dein, main yahin bhi dikha deta hoon."]);
  });
});

describe("leading a customer to the order page", () => {
  // The kurta's card went out a while ago, without the way to order; now they settle their size.
  const sawKurta: StoredMessage[] = [
    { id: "s1", direction: "inbound", source: "customer", contentType: "text", text: "maroon kurta hai?", mediaPath: null, occurredAt: "2026-09-28T15:58:00Z" },
    { id: "s2", direction: "outbound", source: "agent", contentType: "image", text: "*Booti Lawn Kurta (Maroon)*\nQeemat: Rs 3,450\nSizes: M", mediaPath: lawnKurta.imagePaths[0]!, occurredAt: "2026-09-28T15:58:11Z" },
  ];
  const saw = (...more: StoredMessage[]) => {
    const repository = new FakeRepository(shopCatalog);
    repository.history = [...sawKurta, ...more];
    repository.extras = { conversation: { id: "conversation-1", state: "bot_active", activeProductId: lawnKurta.id, summary: null } };
    return repository;
  };
  const page = `${site}/product/hz101-mar?size=M`;
  const ai = (payload: Record<string, unknown>) => agentDeps(vi.fn<typeof fetch>(async () => gemini(payload)));

  it("adds the page with their size when the model answers about it without a link", async () => {
    const response = await processInboundMessage(message("M size hai?"), deps(saw(), { agent: ai({ messages: ["Ji, {{size:P1:M}}."] }), siteUrl: site }));
    expect(texts(response.actions)).toEqual([expect.stringMatching(/M/), `M size order karein: ${page}`]);
  });

  it("doesn't add it twice, without a website, when the size is sold out, or on the way to the team", async () => {
    const linked = await processInboundMessage(message("M size hai?"), deps(saw(), { agent: ai({ messages: ["Ji hai! Yahan se order kar dein: {{order:P1:M}}"] }), siteUrl: site }));
    expect(texts(linked.actions)).toEqual([`Ji hai! Yahan se order kar dein: ${page}`]);
    const justSent: StoredMessage = { id: "s3", direction: "outbound", source: "agent", contentType: "text", text: `M size order karein: ${page}`, mediaPath: null, occurredAt: "2026-09-28T15:58:12Z" };
    const again = await processInboundMessage(message("M size pakka hai?"), deps(saw(justSent), { agent: ai({ messages: ["Ji, {{size:P1:M}}."] }), siteUrl: site }));
    expect(texts(again.actions)).toHaveLength(1);
    expect(texts((await processInboundMessage(message("M size hai?"), deps(saw(), { agent: ai({ messages: ["Ji, {{size:P1:M}}."] }) }))).actions)).toHaveLength(1);
    const gone = await processInboundMessage(message("XL size hai?"), deps(saw(), { agent: ai({ messages: ["{{size:P1:XL}}."] }), siteUrl: site }));
    expect(texts(gone.actions).join(" ")).not.toContain("http");
    const buyer = saw();
    const handed = await processInboundMessage(message("M size order karna hai"), deps(buyer, { agent: ai({ messages: ["Ji zaroor, team isi chat mein confirm karegi."], handoff: { requested: true, reason: "Wants to order: Booti Lawn Kurta (Maroon), size M" } }), siteUrl: site }));
    // Only what goes with it has a link then.
    expect(texts(handed.actions).filter((text) => text.includes("http"))).toEqual([expect.stringMatching(/^Is ke saath ye bhi acha lagega:/)]);
    expect(texts(handed.actions).join("\n")).not.toContain(page);
    expect(buyer.handoffs).toHaveLength(1);
  });

  it("doesn't send a buyer to the website once the team has their order with its size", async () => {
    const say = async (messages: string[], reason: string) => {
      const repository = saw();
      const response = await processInboundMessage(message("ok ye lena hai, COD hai?"), deps(repository, { agent: ai({ messages, handoff: { requested: true, reason } }), siteUrl: site }));
      expect(repository.handoffs).toHaveLength(1);
      const [answer, ...more] = texts(response.actions.filter((action) => action.recipientChatId !== "923249469424@c.us"));
      expect(more).toEqual(["*Order status*: request team ke paas hai ✅ confirm hona baqi ⏳"]);
      return [answer];
    };
    const sized = "Wants to order: Booti Lawn Kurta (Maroon), size M";
    const inStock = "✅ *Booti Lawn Kurta (Maroon)*: M size stock mein hai.";
    expect(await say(["Ji bilkul, iska order yahan se confirm kar dein: {{order:P1:M}}"], sized)).toEqual([`Ji zaroor — maine team ko bata diya hai, wo jald isi chat mein aap se order confirm kar lenge.\n\n${inStock}`]);
    expect(await say(["Zabardast! Team isi chat mein aap se order confirm karegi. Ya yahan se: {{order:P1:M}}"], sized)).toEqual([`Zabardast! Team isi chat mein aap se order confirm karegi.\n\n${inStock}`]);
    // The size is still open: they can pick it there.
    expect(await say(["Size yahan chun lein: {{order:P1}}"], "Wants to order: Booti Lawn Kurta (Maroon)")).toEqual([`Size yahan chun lein: ${site}/product/hz101-mar\n\n✅ *Booti Lawn Kurta (Maroon)* stock mein hai.`]);
  });

  it("leaves it out when the model asks which piece they mean", async () => {
    const response = await processInboundMessage(message("M size chahiye"), deps(saw(), { agent: ai({ messages: ["Kaunsa colour chahiye?"] }), siteUrl: site }));
    expect(texts(response.actions)).toEqual(["Kaunsa colour chahiye?"]);
  });

  it("without the AI, answers the size and gives the page", async () => {
    const response = await processInboundMessage(message("M size hai?"), deps(saw(), { siteUrl: site }));
    expect(texts(response.actions).at(-1)).toBe(`Yahan se order kar dein: ${page}`);
    // Without a website it asks as before.
    expect(texts((await processInboundMessage(message("M size hai?"), deps(saw()))).actions).join(" ")).not.toMatch(/http|order kar dein:/);
  });

  it("without the AI, explains how to order: a tap on the website, not a sale for the team yet", async () => {
    const repository = saw();
    const about = await processInboundMessage(message("order kaise karna hai?"), deps(repository, { siteUrl: site }));
    expect(texts(about.actions)).toEqual([`Bohat aasan hai: yahan apna size chun kar "Order on WhatsApp" dabayein, order isi chat mein aa jayega: ${site}/product/hz101-mar\nYa yahin piece aur size likh dein, aap ki order request team ko mil jayegi.`]);
    expect(repository.handoffs).toHaveLength(0);
    const general = await processInboundMessage(message("how do I order?"), deps(new FakeRepository(shopCatalog), { siteUrl: site }));
    expect(texts(general.actions)).toEqual([`Easy: open the piece you like, pick your size and tap "Order on WhatsApp", it comes straight to this chat: ${site}/\nOr just write the piece and your size here, and our team gets your order request.`]);
    // An order they placed already, or a shop without a website: the team.
    for (const [text, extra] of [["order cancel kaise karna hai?", { siteUrl: site }], ["order kaise karna hai?", {}]] as const) {
      const toTeam = saw();
      await processInboundMessage(message(text), deps(toTeam, extra));
      expect(toTeam.handoffs, text).toHaveLength(1);
    }
  });
});

describe("colours of one design (the owner's live test)", () => {
  it("without the AI, sends one card per design naming the other colours", async () => {
    const repository = new FakeRepository(shopCatalog);
    const response = await processInboundMessage(message("trouser dikhao"), deps(repository));
    const captions = captionsOf(response.actions);
    expect(captions).toHaveLength(1);
    expect(captions[0]).toMatch(/^\*Cambric Straight Trouser \((Black|Ivory|White)\)\*\nQeemat: Rs 2,450\nSizes: M\nAur colours: \w+, \w+$/);
  });

  it("shows the model one line per design, with its other colours", async () => {
    const repository = new FakeRepository(shopCatalog);
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Ji!"] });
    });
    await processInboundMessage(message("trouser hai?"), deps(repository, { agent: agentDeps(agentFetch) }));
    const matches = contextOf(bodies[0]!).split("Matches:\n")[1]!.split("\n\n")[0]!;
    expect(matches.match(/Cambric Straight Trouser/g)).toHaveLength(1);
    expect(matches).toMatch(/Cambric Straight Trouser \(Black\) — trouser, Black, cambric — Rs 2,450 — in stock: M — also in Ivory, White/);
  });

  it("never takes different designs that share a plain name for colours of one", async () => {
    const suit = (n: number, sku: string, color: string) => {
      const id = `cccccccc-cccc-4ccc-8ccc-${String(n).padStart(12, "0")}`;
      return product({ id, sku, name: "Embroidered Lawn Suit", category: "lawn suit", color, imagePaths: [`products/${id}/a.jpg`] });
    };
    const suits = [suit(1, "2001", "Pink"), suit(2, "2003", "Blue"), suit(3, "2007", "Green")];
    const response = await processInboundMessage(message("lawn suit dikhao"), deps(new FakeRepository(suits)));
    expect(captionsOf(response.actions)).toHaveLength(3);
    expect(captionsOf(response.actions).join("\n")).not.toContain("Aur colours");
  });
});

describe('seeing the cards again ("Yehi dekha do then")', () => {
  // The live chat: no jeans, three trouser cards, then "show me these then".
  const sawTrousers: StoredMessage[] = [
    { id: "h1", direction: "inbound", source: "customer", contentType: "text", text: "jeans hai?", mediaPath: null, occurredAt: "2026-09-28T15:58:00Z" },
    { id: "h2", direction: "outbound", source: "agent", contentType: "text", text: "Jeans abhi nahi hain, ye dekhein 👇", mediaPath: null, occurredAt: "2026-09-28T15:58:10Z" },
    ...[blackTrouser, ivoryTrouser, whiteTrouser].map(
      (shown, index): StoredMessage => ({
        id: `h${3 + index}`,
        direction: "outbound",
        source: "agent",
        contentType: "image",
        text: "*Cambric Straight Trouser*\nQeemat: Rs 2,450\nSizes: M",
        mediaPath: shown.imagePaths[0]!,
        occurredAt: `2026-09-28T15:58:1${1 + index}Z`,
      }),
    ),
  ];

  it("asks the model to send the cards again, and sends one card per design even if it lists every colour", async () => {
    const repository = new FakeRepository(shopCatalog);
    repository.history = sawTrousers;
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Ji, ye dekhein 👇"], show_products: ["P1", "P2", "P3"] });
    });
    const response = await processInboundMessage(message("Yehi dekha do then"), deps(repository, { agent: agentDeps(agentFetch) }));
    expect(contextOf(bodies[0]!)).toContain("SYSTEM NOTE: The customer asks to see the items you just showed again: send their cards again in show_products");
    const captions = captionsOf(response.actions);
    expect(captions).toHaveLength(1);
    expect(captions[0]).toMatch(/^\*Cambric Straight Trouser \((Black|Ivory|White)\)\*\n[\s\S]*\nAur colours: \w+, \w+$/);
    // Cards sent again bring no suggestions.
    expect(texts(response.actions)).toEqual(["Ji, ye dekhein 👇"]);
    expect(repository.runs[0]?.diagnostics).toMatchObject({ seeAgain: true });
  });

  it("never answers that they were sent above: a reply pointing up is rewritten, then replaced by the cards", async () => {
    const repository = new FakeRepository(shopCatalog);
    repository.history = sawTrousers;
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Yeh upar bhej diye hain bhai 👇"] });
    });
    const response = await processInboundMessage(message("Yehi dekha do then"), deps(repository, { agent: agentDeps(agentFetch) }));
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toContain("said the items are above or already sent");
    expect(texts(response.actions).join("\n")).not.toMatch(/upar|bhej diye/i);
    expect(texts(response.actions)).toEqual(["Ji zaroor, ye dobara dekhein 👇", "Koi pasand aye to bata dein."]);
    expect(captionsOf(response.actions)).toHaveLength(1);
    expect(repository.runs[0]?.errorCode).toBe("agent_fact_check");
  });

  it("without the AI, sends the cards again", async () => {
    const repository = new FakeRepository(shopCatalog);
    repository.history = sawTrousers;
    const response = await processInboundMessage(message("Yehi dekha do then"), deps(repository));
    expect(response.actions.map((action) => action.type)).toEqual(["text", "image", "text"]);
    expect(texts(response.actions)).toEqual(["Ji zaroor, ye dobara dekhein 👇", "Koi pasand aye to bata dein."]);
    // The first colour sent, naming the others.
    expect(captionsOf(response.actions)).toEqual(["*Cambric Straight Trouser (Black)*\nQeemat: Rs 2,450\nSizes: M\nAur colours: Ivory, White"]);
  });

  it("isn't fooled when they ask for something else", async () => {
    const repository = new FakeRepository(shopCatalog);
    repository.history = sawTrousers;
    const response = await processInboundMessage(message("ye nahi, kuch aur dikhao"), deps(repository));
    expect(repository.runs[0]?.diagnostics).not.toHaveProperty("seeAgain");
    expect(texts(response.actions)[0]).not.toBe("Ji zaroor, ye dobara dekhein 👇");
  });

  // The review's cases: more pieces, or the website, right after the cards.
  it.each(["show me more", "send more pics", "send me the website link"])("doesn't send the same cards again for %j", async (text) => {
    const repository = new FakeRepository(shopCatalog);
    repository.history = sawTrousers;
    const response = await processInboundMessage(message(text), deps(repository, { siteUrl: site }));
    expect(repository.runs[0]?.diagnostics).not.toHaveProperty("seeAgain");
    expect(texts(response.actions).join("\n")).not.toMatch(/here they are again|dobara dekhein/i);
    expect(captionsOf(response.actions).join("\n")).not.toContain("Cambric Straight Trouser");
    // Nor tells the model to, and holds back a card just sent if the model shows it anyway.
    const ai = new FakeRepository(shopCatalog);
    ai.history = sawTrousers;
    const bodies: string[] = [];
    const aiResponse = await processInboundMessage(
      message(text),
      deps(ai, {
        siteUrl: site,
        agent: agentDeps(
          vi.fn<typeof fetch>(async (_url, init) => {
            bodies.push(String(init?.body));
            return gemini({ messages: ["Ji, ye dekhein 👇", "Koi khaas style chahiye?"], show_products: ["P1"] });
          }),
        ),
      }),
    );
    expect(contextOf(bodies[0]!)).not.toContain("see the items you just showed again");
    expect(contextOf(bodies[0]!)).toMatch(/\[P1\] Cambric Straight Trouser \(\w+\) .* — card just sent/);
    expect(captionsOf(aiResponse.actions)).toEqual([]);
    expect(texts(aiResponse.actions)).toEqual(["Koi khaas style chahiye?"]);
  });

  it("without the AI, answers a request for the website right after cards with the link", async () => {
    const repository = new FakeRepository(shopCatalog);
    repository.history = sawTrousers;
    const response = await processInboundMessage(message("send me the website link"), deps(repository, { siteUrl: site }));
    expect(texts(response.actions)[0]).toBe(`Here's our catalog: ${site}/`);
  });

  // The last reply: Ruby's card, then a list suggesting two more pieces by name and link.
  const sawSuggestions: StoredMessage[] = [
    { id: "s1", direction: "inbound", source: "customer", contentType: "text", text: "red kurta?", mediaPath: null, occurredAt: "2026-09-28T15:58:00Z" },
    { id: "s2", direction: "outbound", source: "agent", contentType: "text", text: "Ji, ye dekhein 👇", mediaPath: null, occurredAt: "2026-09-28T15:58:10Z" },
    {
      id: "s3",
      direction: "outbound",
      source: "agent",
      contentType: "image",
      text: "*Ruby Kurta (red)*\nQeemat: Rs 3,200\nSizes: S",
      mediaPath: redKurta.imagePaths[0]!,
      occurredAt: "2026-09-28T15:58:11Z",
    },
    {
      id: "s4",
      direction: "outbound",
      source: "agent",
      contentType: "text",
      text: `Ye bhi pasand aa sakte hain:\n• Emerald Lawn Kurta (green) – Rs 4,500 – ${site}/product/${greenKurta.id}\n• Oxford Shirt (blue) – Rs 2,800 – ${site}/product/${blueShirt.id}`,
      mediaPath: null,
      occurredAt: "2026-09-28T15:58:12Z",
    },
  ];

  const pictured = (product: CatalogItem) => ({ ...product, imagePaths: [`products/${product.id}/a.jpg`] });

  it("right after a suggestion list, sends the pieces it named when asked for their photos", async () => {
    const repository = new FakeRepository([pictured(blueShirt), redKurta, pictured(greenKurta)]);
    repository.history = sawSuggestions;
    const response = await processInboundMessage(message("inki pics bhejo"), deps(repository));
    expect(texts(response.actions)[0]).toBe("Ji, ye dekhein 👇");
    expect(repository.runs[0]?.candidateProductIds).toEqual([greenKurta.id, blueShirt.id]);
    // Without a photo there's nothing to send yet: the team does.
    const none = new FakeRepository();
    none.history = sawSuggestions;
    const asked = await processInboundMessage(message("inki pics bhejo"), deps(none));
    expect(texts(asked.actions)[0]).toBe("Photo abhi mere paas nahi hai, maine team ko bata diya hai. Wo jald isi chat mein bhej denge.");
    expect(texts(asked.actions).at(-1)).toMatch(/Asks about a photo[^]*Emerald Lawn Kurta[^]*Oxford Shirt/);
    // "Again" means the card itself.
    const again = new FakeRepository();
    again.history = sawSuggestions;
    const resent = await processInboundMessage(message("inko dobara bhejo"), deps(again));
    expect(texts(resent.actions)[0]).toBe("Ji zaroor, ye dobara dekhein 👇");
    expect(again.runs[0]?.candidateProductIds).toEqual([redKurta.id]);
  });

  it("right after a suggestion list, tells the model which pieces they want to see", async () => {
    const repository = new FakeRepository([pictured(blueShirt), redKurta, pictured(greenKurta)]);
    repository.history = sawSuggestions;
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Ji!"] });
    });
    await processInboundMessage(message("inki pics bhejo"), deps(repository, { agent: agentDeps(agentFetch) }));
    const context = contextOf(bodies[0]!);
    const ref = (name: string) => context.match(new RegExp(`\\[(P\\d+)\\] ${name}`))![1]!;
    expect(context).toContain(
      `SYSTEM NOTE: The customer asks to see the pieces your last message suggested (${ref("Emerald Lawn Kurta")}, ${ref("Oxford Shirt")}): send their cards in show_products.`,
    );
    expect(context).not.toContain("see the items you just showed again");
  });
});

describe("suggestions after new cards", () => {
  const showsRuby = (extra: Record<string, unknown> = {}) =>
    vi.fn<typeof fetch>(async (_url, init) => {
      const ruby = contextOf(String(init?.body)).match(/\[(P\d+)\] Ruby Kurta/)![1]!;
      return gemini({ messages: ["Ye dekhein 👇", "Kaunsa size chahiye?"], show_products: [ruby], ...extra });
    });

  it("follow the card with related pieces and the category, linked when the website is known", async () => {
    const response = await processInboundMessage(message("red kurta hai?"), deps(new FakeRepository(), { agent: agentDeps(showsRuby()), siteUrl: site }));
    expect(response.actions.map((action) => action.type)).toEqual(["text", "image", "text", "text"]);
    expect(texts(response.actions)[1]).toBe(
      `Ye bhi pasand aa sakte hain:\n• Emerald Lawn Kurta (green) – Rs 4,500 – ${site}/product/${greenKurta.id}\nKurta collection dekhein: ${site}/?category=kurta`,
    );
  });

  it("leave out a piece the reply itself names", async () => {
    // Ruby has no L; the model shows Ruby's card and names Emerald (which has L) in its text.
    const namesEmerald = vi.fn<typeof fetch>(async (_url, init) => {
      const context = contextOf(String(init?.body));
      const ref = (name: string) => context.match(new RegExp(`\\[(P\\d+)\\] ${name}`))![1]!;
      const [ruby, emerald] = [ref("Ruby Kurta"), ref("Emerald Lawn Kurta")];
      return gemini({ messages: [`{{product:${ruby}}} mein {{size:${ruby}:L}} 👇`, `Lekin {{product:${emerald}}} mein {{size:${emerald}:L}}.`], show_products: [ruby] });
    });
    const withL = { ...greenKurta, variants: [{ size: "L", normalizedSize: "L", stockQty: 2 }] };
    const response = await processInboundMessage(message("red kurta L size?"), deps(new FakeRepository([blueShirt, redKurta, withL]), { agent: agentDeps(namesEmerald), siteUrl: site }));
    expect(texts(response.actions).join("\n")).not.toContain("• Emerald Lawn Kurta");
    expect(texts(response.actions)).toContain(`Kurta collection dekhein: ${site}/?category=kurta`);
  });

  it("leave out what the bot named in its last replies", async () => {
    const repository = new FakeRepository();
    repository.history = [
      { id: "h1", direction: "inbound", source: "customer", contentType: "text", text: "lawn?", mediaPath: null, occurredAt: "2026-09-28T15:58:00Z" },
      { id: "h2", direction: "outbound", source: "agent", contentType: "text", text: "*Emerald Lawn Kurta* lawn mein hai", mediaPath: null, occurredAt: "2026-09-28T15:58:10Z" },
    ];
    const response = await processInboundMessage(message("red kurta hai?"), deps(repository, { agent: agentDeps(showsRuby()), siteUrl: site }));
    expect(texts(response.actions)[1]).toBe(`Kurta collection dekhein: ${site}/?category=kurta`);
  });

  it("give only the category after three cards, and don't repeat a category link the reply has", async () => {
    const kurtas = [redKurta, greenKurta, lawnKurta, product({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Chikan Kurta", category: "kurta", color: "white" })];
    const three = vi.fn<typeof fetch>(async () => gemini({ messages: ["Ye dekhein 👇"], show_products: ["P1", "P2", "P3"] }));
    const response = await processInboundMessage(message("kurta dikhao"), deps(new FakeRepository(kurtas), { agent: agentDeps(three), siteUrl: site }));
    expect(texts(response.actions).at(-1)).toMatch(/order karein\.\n\nKurta collection dekhein: https:\/\/huzaifa\.pk\/\?category=kurta$/);
    const linked = vi.fn<typeof fetch>(async () => gemini({ messages: ["Ye dekhein 👇 Baaqi yahan: {{catalog:kurta}}"], show_products: ["P1", "P2", "P3"] }));
    const again = await processInboundMessage(message("kurta dikhao"), deps(new FakeRepository(kurtas), { agent: agentDeps(linked), siteUrl: site }));
    expect(texts(again.actions).join("\n")).not.toContain("collection dekhein");
    // Nothing to add without the website: three cards are plenty.
    const plain = await processInboundMessage(message("kurta dikhao"), deps(new FakeRepository(kurtas), { agent: agentDeps(three) }));
    expect(texts(plain.actions).join("\n")).not.toMatch(/collection dekhein|pasand aa sakte/);
    // The same messages as with the website: the category line stood at the end of the list.
    expect(plain.actions).toHaveLength(response.actions.length);
  });
});

describe("photos with a caption", () => {
  const embedding = () => new Response(JSON.stringify({ embedding: { values: Array.from({ length: 768 }, () => 0.01) } }), { status: 200 });
  const photoMessage = (caption: string) =>
    message(caption, { type: "image", media: { objectPath: `messages/${"a".repeat(24)}/${"b".repeat(32)}.jpg`, mimeType: "image/jpeg", sizeBytes: 2048 } });
  const photoDeps = (repository: FakeRepository, extra: Partial<OrchestratorDependencies> = {}) =>
    deps(repository, {
      loadImage: async () => ({ base64: "Q1VTVE9NRVI=", mimeType: "image/jpeg" }),
      photoSearch: { apiKey: ["e".repeat(30)], model: "gemini-embedding-2", fetchImpl: vi.fn<typeof fetch>(async () => embedding()) },
      ...extra,
    });
  // The abaya's photo is the closest, but the caption says it's a kurta.
  const hits: PhotoHit[] = [
    { id: abaya.id, similarity: 0.96, imagePath: abaya.imagePaths[0]! },
    { id: greenKurta.id, similarity: 0.95, imagePath: null },
    { id: redKurta.id, similarity: 0.8, imagePath: redKurta.imagePaths[0]! },
  ];

  it("asks for more matches, and among about equally similar photos puts the ones fitting the caption first", async () => {
    const repository = new FakeRepository([abaya, blueShirt, redKurta, greenKurta]);
    repository.photo = hits;
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Ji, ye dekhein 👇"], show_products: ["P1"] });
    });
    await processInboundMessage(photoMessage("ye wala kurta hai?"), photoDeps(repository, { agent: agentDeps(agentFetch) }));
    expect(repository.photoQueries).toEqual([{ count: 10, minSimilarity: 0.6 }]);
    // The kurta first, but the abaya, the most similar photo, is still compared; the much less similar kurta isn't.
    expect(contextOf(bodies[0]!)).toMatch(
      /Looks like the customer's photo \(image similarity, best first; among about equally similar ones, those matching their words \(kurta\) first[^\n]*\n\[P\d+\] Emerald Lawn Kurta \(green\)[^\n]*\n\[P\d+\] Black Abaya[^\n]*\nSearch for the new message/,
    );
    expect(repository.runs[0]?.diagnostics).toMatchObject({
      photo: { words: "kurta", hits: ["Emerald Lawn Kurta (green) 0.95 fits 3", "Black Abaya 0.96", "Ruby Kurta (red) 0.80 fits 3"] },
    });
  });

  it("without the AI, offers a photo match only when it is clearly the most similar, whatever the caption says", async () => {
    // The abaya is as close as the kurta the caption names: no guess; the caption's words are searched instead.
    const repository = new FakeRepository([abaya, blueShirt, redKurta, greenKurta]);
    repository.photo = hits;
    const response = await processInboundMessage(photoMessage("ye wala kurta hai?"), photoDeps(repository));
    expect(texts(response.actions)[0]).toBe("Is se milte julte ye hain 👇");
    expect(texts(response.actions).join("\n")).not.toContain("Kya ye wala hai?");
    // Without words the closest photo (the abaya) isn't clearly ahead either: no guess.
    const plain = new FakeRepository([abaya, blueShirt, redKurta, greenKurta]);
    plain.photo = hits;
    const unsure = await processInboundMessage(photoMessage("ye available hai?"), photoDeps(plain));
    expect(plain.photoQueries).toEqual([{ count: 5, minSimilarity: 0.6 }]);
    expect(texts(unsure.actions)[0]).toMatch(/^Photo ka shukriya!/);
  });

  // The review's case: a screenshot of the shop's own post of the maroon kurta matches it near-identically, other
  // garments' photos far less. A caption naming a near colour, or what goes with it, never loses that match.
  it.each(["ye red kurta available hai?", "is kurta ke saath trouser milega?", "kya is ke saath dupatta bhi hai?", "ye kameez kitne ki hai?"])(
    "keeps a near-identical photo match whatever the caption says: %s",
    async (caption) => {
      const near: PhotoHit[] = [
        { id: lawnKurta.id, similarity: 0.95, imagePath: lawnKurta.imagePaths[0]! },
        { id: redKurta.id, similarity: 0.75, imagePath: redKurta.imagePaths[0]! },
        { id: blueShirt.id, similarity: 0.72, imagePath: null },
        { id: greenKurta.id, similarity: 0.7, imagePath: null },
      ];
      const repository = new FakeRepository([lawnKurta, redKurta, blueShirt, greenKurta, ...[blackTrouser, ivoryTrouser]]);
      repository.photo = near;
      const response = await processInboundMessage(photoMessage(caption), photoDeps(repository));
      expect(texts(response.actions)[0]).toMatch(/^(Kya ye wala hai\?|Is it this one\?) 👇$/);
      expect(captionsOf(response.actions)[0]).toMatch(/^\*Booti Lawn Kurta \(Maroon\)\*/);
      // The model compares just that one.
      const ai = new FakeRepository([lawnKurta, redKurta, blueShirt, greenKurta, ...[blackTrouser, ivoryTrouser]]);
      ai.photo = near;
      const bodies: string[] = [];
      const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
        bodies.push(String(init?.body));
        return gemini({ messages: ["Ji!"] });
      });
      await processInboundMessage(photoMessage(caption), photoDeps(ai, { agent: agentDeps(agentFetch) }));
      const photoLines = contextOf(bodies[0]!).split(/Looks like the customer's photo[^\n]*\n/)[1]!.split("\nSearch for the new message")[0]!;
      expect(photoLines).toMatch(/^\[P\d+\] Booti Lawn Kurta \(Maroon\)[^\n]*$/);
    },
  );
});

describe("sold-out products", () => {
  // Sold out in every size: never offered, shown only when the customer asks for exactly this piece.
  const soldOutShalwar = product({
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    sku: "SH-200",
    name: "Cotton Shalwar",
    category: "shalwar",
    color: "black",
    material: "cotton",
    imagePaths: ["products/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/a.jpg"],
    variants: [{ size: "Free Size", normalizedSize: "FREE", stockQty: 0 }],
  });
  const catalog = [...shopCatalog, soldOutShalwar];
  const shalwarRef = (body: string) => contextOf(body).match(/\[(P\d+)\] Cotton Shalwar/)?.[1] ?? "P99";

  it('without the AI, never shows it among the matches (the eval\'s "trouser dikhao")', async () => {
    const response = await processInboundMessage(message("trouser dikhao"), deps(new FakeRepository(catalog)));
    expect(captionsOf(response.actions).length).toBeGreaterThan(0);
    expect(captionsOf(response.actions).join("\n")).not.toContain("Cotton Shalwar");
  });

  it("holds back the model's card for it when it's offered as an option", async () => {
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return gemini({ messages: ["Ji, ye dekhein 👇"], show_products: ["P1", shalwarRef(String(init?.body))] });
    });
    const response = await processInboundMessage(message("trouser dikhao"), deps(new FakeRepository(catalog), { agent: agentDeps(agentFetch) }));
    expect(contextOf(bodies[0]!)).toMatch(/\[P\d+\] Cotton Shalwar \(black\) .*OUT OF STOCK/);
    expect(captionsOf(response.actions)).toHaveLength(1);
    expect(captionsOf(response.actions)[0]).toMatch(/^\*Cambric Straight Trouser \(\w+\)\*/);
  });

  it("shows it when the customer names it, saying it's sold out", async () => {
    const rules = await processInboundMessage(message("Cotton Shalwar hai?"), deps(new FakeRepository(catalog)));
    expect(captionsOf(rules.actions)[0]).toMatch(/^\*Cotton Shalwar \(black\)\*\nQeemat: Rs 3,000\nFilhal stock mein nahi/);
    expect(texts(rules.actions)).toContain("*Cotton Shalwar* abhi stock mein nahi hai.");
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      const ref = shalwarRef(String(init?.body));
      return gemini({ messages: [`{{product:${ref}}} abhi khatam hai 👇`], show_products: [ref] });
    });
    const ai = await processInboundMessage(message("Cotton Shalwar hai?"), deps(new FakeRepository(catalog), { agent: agentDeps(agentFetch) }));
    expect(captionsOf(ai.actions)[0]).toMatch(/^\*Cotton Shalwar \(black\)\*/);
  });

  it("shows it by its code, or as the product under discussion", async () => {
    const coded = await processInboundMessage(message("code SH-200 hai?"), deps(new FakeRepository(catalog)));
    expect(captionsOf(coded.actions)[0]).toMatch(/^\*Cotton Shalwar \(black\)\*/);
    expect(texts(coded.actions)[0]).toBe("Ji, ye raha 👇");
    expect(texts(coded.actions)).toContain("*Cotton Shalwar* abhi stock mein nahi hai.");
    expect(texts(coded.actions).join("\n")).not.toContain("Kaunsa size chahiye?");
    const discussing = new FakeRepository(catalog);
    discussing.extras = { conversation: { id: "conversation-1", state: "bot_active", activeProductId: soldOutShalwar.id, summary: null } };
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => gemini({ messages: ["Ye abhi khatam hai 👇"], show_products: [shalwarRef(String(init?.body))] }));
    const response = await processInboundMessage(message("kab tak aayegi?"), deps(discussing, { agent: agentDeps(agentFetch) }));
    expect(captionsOf(response.actions)[0]).toMatch(/^\*Cotton Shalwar \(black\)\*/);
  });
});

describe("messages that never reached the customer", () => {
  // A reply whose texts and cards all failed to send, or were never confirmed (still pending when the customer wrote
  // again): the customer saw none of it.
  const neverArrived = (deliveryState: "failed" | "pending"): StoredMessage[] => [
    { id: "u1", direction: "inbound", source: "customer", contentType: "text", text: "jeans hai?", mediaPath: null, occurredAt: "2026-09-28T15:58:00Z", deliveryState: null },
    { id: "u2", direction: "outbound", source: "agent", contentType: "text", text: "Jeans abhi nahi hain, ye dekhein 👇", mediaPath: null, occurredAt: "2026-09-28T15:58:10Z", deliveryState },
    ...[blackTrouser, ivoryTrouser, whiteTrouser].map(
      (shown, index): StoredMessage => ({
        id: `u${3 + index}`,
        direction: "outbound",
        source: "agent",
        contentType: "image",
        text: "*Cambric Straight Trouser*\nQeemat: Rs 2,450\nSizes: M",
        mediaPath: shown.imagePaths[0]!,
        occurredAt: `2026-09-28T15:58:1${1 + index}Z`,
        deliveryState,
      }),
    ),
    { id: "u6", direction: "outbound", source: "agent", contentType: "text", text: "Ye teeno cambric ki hain.", mediaPath: null, occurredAt: "2026-09-28T15:58:15Z", deliveryState },
  ];
  // That reply made its first card the product under discussion.
  const afterIt = (deliveryState: "failed" | "pending") => {
    const repository = new FakeRepository(shopCatalog);
    repository.history = neverArrived(deliveryState);
    repository.extras = { conversation: { id: "conversation-1", state: "bot_active", activeProductId: blackTrouser.id, summary: null } };
    return repository;
  };
  const trouserRef = (body: string) => body.match(/\[(P\d+)\] Cambric Straight Trouser \((?:Black|Ivory|White)\)/)?.[1] ?? "P99";
  const expectNothingOfIt = (context: string) => {
    expect(context).toContain("jeans hai?");
    for (const undelivered of ["Jeans abhi nahi hain", "Ye teeno cambric ki hain.", "[product photo]", "Already shown in this chat", "card just sent"]) {
      expect(context).not.toContain(undelivered);
    }
  };

  it.each(["failed", "pending"] as const)("sends its cards as new when the customer asks again, and the model hears nothing of it (%s)", async (deliveryState) => {
    const repository = afterIt(deliveryState);
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      const body = String(init?.body);
      bodies.push(body);
      return gemini({ messages: ["Ji, ye dekhein 👇", "Koi pasand aye to bata dein."], show_products: [trouserRef(body)] });
    });
    const response = await processInboundMessage(message("trouser hai?"), deps(repository, { agent: agentDeps(agentFetch), siteUrl: site }));
    expectNothingOfIt(contextOf(bodies[0]!));
    expect(captionsOf(response.actions)).toHaveLength(1);
    expect(captionsOf(response.actions)[0]).toMatch(/^\*Cambric Straight Trouser \((?:Black|Ivory|White)\)\*/);
    // A new card: the way to the rest of the category follows it.
    expect(texts(response.actions)).toEqual(["Ji, ye dekhein 👇", "Trouser collection dekhein: https://huzaifa.pk/?category=trouser", "Koi pasand aye to bata dein."]);
  });

  it('sends those cards for "Yehi dekha do", as new ones, never "again"', async () => {
    const repository = afterIt("failed");
    const bodies: string[] = [];
    const agentFetch = vi.fn<typeof fetch>(async (_url, init) => {
      const body = String(init?.body);
      bodies.push(body);
      return gemini({ messages: ["Ji, ye dekhein 👇"], show_products: [trouserRef(body)] });
    });
    const response = await processInboundMessage(message("Yehi dekha do then"), deps(repository, { agent: agentDeps(agentFetch), siteUrl: site }));
    const context = contextOf(bodies[0]!);
    expectNothingOfIt(context);
    // Listed apart and named in the note, so the model can send them without calling them sent before.
    expect(context).toMatch(/never reached the customer \(sending failed — they haven't seen these\):\n\[P\d+\] Cambric Straight Trouser \(Black\)/);
    expect(context).toMatch(/SYSTEM NOTE: The customer asks to see the items your last reply showed, but those cards never reached them \(sending failed\): send them in show_products \(P\d+\)/);
    expect(context).not.toContain("asks to see the items you just showed again");
    expect(repository.runs[0]?.diagnostics).toMatchObject({ seeAgain: true, undelivered: ["Cambric Straight Trouser (Black)", "Cambric Straight Trouser (Ivory)", "Cambric Straight Trouser (White)"] });
    // One card per design, as a new one: the way to the rest of the category follows it.
    expect(captionsOf(response.actions)).toEqual([expect.stringMatching(/^\*Cambric Straight Trouser \(Black\)\*\n[\s\S]*\nAur colours: Ivory, White/)]);
    expect(texts(response.actions)).toEqual(["Ji, ye dekhein 👇", "Trouser collection dekhein: https://huzaifa.pk/?category=trouser"]);
    // Without the AI too.
    const rules = await processInboundMessage(message("Yehi dekha do then"), deps(afterIt("pending")));
    expect(texts(rules.actions)).toEqual(["Ji, ye dekhein 👇", "Koi pasand aye to bata dein."]);
    expect(captionsOf(rules.actions)).toEqual(["*Cambric Straight Trouser (Black)*\nQeemat: Rs 2,450\nSizes: M\nAur colours: Ivory, White"]);
  });

  it('for "Yehi dekha do", sends the cards a delivered text pointed at, or else the last cards the customer did get', async () => {
    // Only the cards failed: the text that pointed at them arrived.
    const textArrived = new FakeRepository(shopCatalog);
    textArrived.history = neverArrived("failed").map((sent) => (sent.id === "u2" ? { ...sent, deliveryState: "sent" as const } : sent));
    const pointedAt = await processInboundMessage(message("Yehi dekha do then"), deps(textArrived));
    expect(texts(pointedAt.actions)).toEqual(["Ji, ye dekhein 👇", "Koi pasand aye to bata dein."]);
    expect(captionsOf(pointedAt.actions)[0]).toMatch(/^\*Cambric Straight Trouser \(Black\)\*/);
    // Nothing of the last reply arrived, but the one before brought a card: that's what they saw last.
    const sawKurta = new FakeRepository(shopCatalog);
    sawKurta.history = [
      { id: "k1", direction: "inbound", source: "customer", contentType: "text", text: "kurta hai?", mediaPath: null, occurredAt: "2026-09-28T15:50:00Z" },
      { id: "k2", direction: "outbound", source: "agent", contentType: "image", text: "*Booti Lawn Kurta*\nQeemat: Rs 3,450\nSizes: M", mediaPath: lawnKurta.imagePaths[0]!, occurredAt: "2026-09-28T15:50:10Z", deliveryState: "sent" },
      ...neverArrived("failed"),
    ];
    const sawLast = await processInboundMessage(message("Yehi dekha do then"), deps(sawKurta));
    expect(texts(sawLast.actions)[0]).toBe("Ji zaroor, ye dobara dekhein 👇");
    expect(captionsOf(sawLast.actions)).toEqual([expect.stringMatching(/^\*Booti Lawn Kurta \(Maroon\)\*/)]);
  });

  it("leaves them out of the conversation summary", async () => {
    const repository = afterIt("failed");
    repository.extras = { ...repository.extras, inboundTotal: 8 };
    const tasks: (() => Promise<void>)[] = [];
    const bodies: string[] = [];
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(gemini({ messages: ["Ji!"] }))
      .mockImplementationOnce(async (_url, init) => {
        bodies.push(String(init?.body));
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: "Asked for jeans." }) }] } }] }), { status: 200 });
      });
    await processInboundMessage(message("ok"), deps(repository, { agent: agentDeps(fetchImpl), defer: (task) => tasks.push(task) }));
    await Promise.all(tasks.map((task) => task()));
    expect(bodies[0]).toContain("jeans hai?");
    expect(bodies[0]).not.toContain("Jeans abhi nahi hain");
    expect(bodies[0]).not.toContain("Cambric Straight Trouser");
  });
});

describe("capActions", () => {
  const chat = "98100000000068@lid";
  const action = (type: "text" | "image", id: string, recipientChatId = chat): OutboundAction =>
    type === "text" ? { actionId: id, recipientChatId, type, text: id } : { actionId: id, recipientChatId, type, objectPath: `${id}.jpg`, url: `https://x/${id}.jpg`, caption: id };

  it("drops the suggestions first, then extra cards, never the owner's alert", () => {
    const reply = [action("text", "t1"), action("image", "c1"), action("image", "c2"), action("image", "c3"), action("text", "suggest"), action("text", "t2"), action("text", "t3")];
    const alert = action("text", "alert", support);
    const ids = (actions: OutboundAction[]) => actions.map((entry) => entry.actionId);
    expect(ids(capActions([...reply, action("image", "c4"), alert], chat, "suggest"))).toEqual(["t1", "c1", "c2", "c3", "t2", "t3", "c4", "alert"]);
    expect(ids(capActions([...reply, action("image", "c4"), action("image", "c5"), alert], chat, "suggest"))).toEqual(["t1", "c1", "c2", "c3", "t2", "t3", "c4", "alert"]);
    // Under the cap nothing goes, the suggestions included.
    expect(ids(capActions(reply, chat, "suggest"))).toEqual(ids(reply));
  });
});
