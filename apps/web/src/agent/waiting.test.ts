import type { InboundMessage, OutboundAction } from "@huzaifa/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GeminiError, resetModelHealth } from "../ai/gemini";
import type { AgentRunRecord, BrainRepository } from "../catalog/repository";
import { MemoryOrderStore } from "../orders/test-store";
import { DEFAULT_SHOP_SETTINGS } from "../shop/settings";
import { AgentRejectedError } from "./agent";
import type { StoredMessage } from "./memory";
import { answerWaiting, processInboundMessage, type OrchestratorDependencies } from "./orchestrator";
import { hoodie, jeans, PICTURE, reply } from "./test-chat";
import { TestDb } from "./test-db";
import { joined, pauseAfter, turnsOf, waitingAlert, willAnswerLater } from "./waiting";
import { SupabaseWaitingStore } from "./waiting-store";

const CUSTOMER = "920000000001@c.us";
const TEAM = "923000000000@c.us";
const START = Date.parse("2026-09-28T16:00:00.000Z");
const MINUTE = 60_000;

const overloaded = () => new Response(JSON.stringify({ error: { message: "The model is overloaded" } }), { status: 503 });
const limit = () => new Response(JSON.stringify({ error: { message: "Quota exceeded for requests per minute" } }), { status: 429 });
const wrongKey = () => new Response(JSON.stringify({ error: { message: "API key not valid" } }), { status: 403 });

// A shop with one chat, its database, and an AI that can be down.
function shop({ orders, chatId = CUSTOMER }: { orders?: MemoryOrderStore; chatId?: string } = {}) {
  let time = START;
  const db = new TestDb(() => time);
  const contact = db.insert("contacts", { whatsapp_chat_id: chatId, display_name: "Ali", customer_name: null, location: null, preferred_language: "roman_ur", phone_number: null });
  const conversation = db.insert("conversations", { contact_id: contact.id, state: "bot_active", active_product_id: null, summary: null, contacts: contact });
  const store = new SupabaseWaitingStore(db.client, () => time);
  const runs: AgentRunRecord[] = [];
  const asked: string[] = [];
  let ai: () => Response = overloaded;
  const write = (row: Record<string, unknown>) => db.insert("messages", { conversation_id: conversation.id, direction: "outbound", source: "agent", content_type: "text", occurred_at: new Date(time).toISOString(), delivery_state: "sent", ...row });
  const known = new Set<string>();
  const repository = {
    ingestInbound: async (message: InboundMessage) => {
      const duplicate = known.has(message.eventId);
      known.add(message.eventId);
      const row = duplicate ? undefined : write({ direction: "inbound", source: "customer", content_type: message.type, text_content: message.text ?? null, media_path: message.media?.objectPath ?? null, occurred_at: message.occurredAt, delivery_state: null });
      const total = db.tables.messages!.length;
      return { duplicate, conversation: { id: conversation.id, state: conversation.state, activeProductId: null, summary: null }, contact: { displayName: "Ali", customerName: null, location: null, preferredLanguage: "roman_ur" }, inboundMessageId: row?.id, firstContact: total === 1, recentInboundCount: 1, totalMessages: total };
    },
    loadRecentMessages: async () =>
      db.tables.messages!.map((row): StoredMessage => ({ id: String(row.id), direction: row.direction as "inbound", source: row.source as "customer", contentType: row.content_type as "text", text: (row.text_content as string) ?? null, mediaPath: (row.media_path as string) ?? null, occurredAt: String(row.occurred_at), deliveryState: (row.delivery_state as "sent") ?? undefined })),
    loadCatalog: async () => [hoodie, jeans],
    saveActions: async (_id: string, actions: OutboundAction[], customer: string) => {
      for (const action of actions) write({ source: action.recipientChatId === customer ? "agent" : "system", content_type: action.type, text_content: action.type === "text" ? action.text : action.caption });
    },
    recordAgentRun: async (run: AgentRunRecord) => void runs.push(run),
    ownerRepliedSince: async (_id: string, since: string) => db.tables.messages!.some((row) => row.source === "human" && String(row.created_at) >= since),
    matchProducts: async () => [], matchProductImages: async () => [], beginHandoff: async () => {}, markHandoffPending: async () => {}, rememberProduct: async () => {}, saveCustomerDetails: async () => {}, saveSummary: async () => {}, openHandoff: async () => null, replayPendingActions: async () => [],
  } as unknown as BrainRepository;
  const deps = (): OrchestratorDependencies => ({
    repository, waiting: store, supportChatId: TEAM, shop: DEFAULT_SHOP_SETTINGS, orders, now: () => new Date(time),
    loadImage: async () => ({ base64: "AAAA", mimeType: "image/jpeg" }),
    agent: {
      apiKey: ["k".repeat(30)], models: ["writer"], budgetMs: 20_000,
      fetchImpl: (async (_url: unknown, init?: RequestInit) => {
        asked.push(String(init?.body));
        return ai();
      }) as typeof fetch,
    },
  });
  let sequence = 0;
  const message = (text: string, more: Partial<InboundMessage> = {}): InboundMessage => {
    const id = `e${++sequence}`;
    return { eventId: id, messageId: id, chatId, occurredAt: new Date(time).toISOString(), type: "text", text, canWait: true, ...more };
  };
  const textOf = (actions: OutboundAction[], to = chatId) => actions.filter((action) => action.recipientChatId === to).map((action) => (action.type === "text" ? action.text : (action.caption ?? ""))).join("\n");
  const answered = async (task: Promise<{ actions: OutboundAction[]; waitMs?: number }>) => {
    const { actions, waitMs } = await task;
    return { said: textOf(actions), alert: textOf(actions, TEAM), waitMs };
  };
  return {
    db, store, runs, asked, conversation, message,
    outcomes: () => db.tables.agent_runs!.map((row) => row.outcome),
    setAi: (answer: () => Response) => {
      // What the AI client remembers of a model that failed is over as well.
      resetModelHealth();
      ai = answer;
    },
    pass: (ms: number) => void (time += ms),
    teamWrites: (text: string) => void write({ source: "human", text_content: text }),
    write: (text: string, more?: Partial<InboundMessage>) => answered(processInboundMessage(message(text, more), deps())),
    send: (one: InboundMessage) => answered(processInboundMessage(one, deps())),
    again: () => answered(answerWaiting(chatId, deps())),
  };
}

beforeEach(() => {
  resetModelHealth();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("a message that comes while the AI is at its limit or overloaded", () => {
  it("gets no ready-made reply, and the AI's own once it works again", async () => {
    for (const down of [overloaded, limit]) {
      const chat = shop();
      chat.setAi(down);
      const first = await chat.write("koi achi hoodie hai?");
      expect(first).toMatchObject({ said: "", alert: "" });
      expect(first.waitMs).toBeGreaterThanOrEqual(30_000);
      expect(chat.outcomes()).toEqual(["waiting"]);
      expect(await chat.store.chats()).toEqual([CUSTOMER]);

      chat.pass(2 * MINUTE);
      chat.setAi(() => reply({ messages: ["Ji, ye dekhein."] }));
      const later = await chat.again();
      expect(later.said).toContain("Ji, ye dekhein");
      expect(later.waitMs).toBeUndefined();
      expect(chat.outcomes()).toEqual(["answered_later"]);
      expect(chat.runs).toMatchObject([{ outcome: "reply_products", diagnostics: { waited: { messages: 1, tries: 1 } } }]);
      // Once, and the words aren't kept a second time.
      expect(await chat.again()).toMatchObject({ said: "", waitMs: undefined });
      expect(JSON.stringify(chat.db.tables.agent_runs)).not.toContain("hoodie");
    }
  });

  it("waits on while the AI still fails, longer each time", async () => {
    const chat = shop();
    const waits = [(await chat.write("koi achi hoodie hai?")).waitMs];
    for (let index = 0; index < 3; index += 1) {
      resetModelHealth();
      waits.push((await chat.again()).waitMs);
    }
    expect(waits).toEqual([30_000, 60_000, 2 * MINUTE, 3 * MINUTE]);
    expect(chat.outcomes()).toEqual(["waiting"]);
    expect(chat.db.tables.messages).toHaveLength(1);
    expect(chat.runs).toEqual([]);
  });

  it("has the AI say sorry when the wait was a long one", async () => {
    const chat = shop();
    await chat.write("koi achi hoodie hai?");
    chat.pass(25 * MINUTE);
    chat.setAi(() => reply({ messages: ["Ji, ye dekhein."] }));
    chat.asked.length = 0;
    await chat.again();
    expect(chat.asked[0]).toContain("They sent this 25 minutes ago");
  });

  it("is answered by the rules when nobody would ask again, or the AI won't come back by itself", async () => {
    const older = shop();
    expect((await older.write("salam", { canWait: undefined })).said).not.toBe("");
    expect(older.outcomes()).toEqual([]);

    const noKey = shop();
    noKey.setAi(wrongKey);
    expect((await noKey.write("salam")).said).not.toBe("");
    expect(noKey.outcomes()).toEqual([]);

    const unsaved = shop();
    vi.spyOn(unsaved.store, "keep").mockResolvedValue(false);
    expect((await unsaved.write("salam")).said).not.toBe("");
  });

  it("isn't taken for lost when the gateway sends it once more", async () => {
    const chat = shop();
    const one = chat.message("koi achi hoodie hai?");
    await chat.send(one);
    const twice = await chat.send(one);
    expect(twice.said).toBe("");
    expect(twice.waitMs).toBeGreaterThan(0);
    expect(chat.outcomes()).toEqual(["waiting"]);
  });
});

describe("what needs no AI goes out at once", () => {
  it("a person is called in", async () => {
    const chat = shop();
    const { said, alert } = await chat.write("mujhe kisi insaan se baat karni hai");
    expect(said).not.toBe("");
    expect(alert).not.toBe("");
    expect(chat.outcomes()).toEqual([]);
  });

  it("an order is taken", async () => {
    const chat = shop({ orders: new MemoryOrderStore([hoodie, jeans]) });
    const { said } = await chat.write("BDG hoodie L mein order kar dein");
    expect(said).toContain("BDG Hoodie");
    expect(chat.outcomes()).toEqual([]);
  });
});

describe("the team replies first", () => {
  it("leaves the customer to them, without asking the AI", async () => {
    const chat = shop();
    await chat.write("koi achi hoodie hai?");
    chat.pass(MINUTE);
    chat.teamWrites("Ji bhai, bata raha hoon");
    chat.setAi(() => reply({ messages: ["Ji, ye dekhein."] }));
    chat.asked.length = 0;
    expect(await chat.again()).toEqual({ said: "", alert: "", waitMs: undefined });
    expect(chat.asked).toEqual([]);
    expect(chat.outcomes()).toEqual(["left_to_team"]);
  });

  it("and when they only switched the bot off there", async () => {
    const chat = shop();
    await chat.write("koi achi hoodie hai?");
    chat.conversation.state = "human_active";
    expect((await chat.again()).said).toBe("");
    expect(chat.outcomes()).toEqual(["left_to_team"]);
  });

  it("or while the AI is writing its answer", async () => {
    const chat = shop();
    await chat.write("koi achi hoodie hai?");
    chat.pass(MINUTE);
    chat.setAi(() => {
      chat.teamWrites("Ji bhai");
      return reply({ messages: ["Ji, ye dekhein."] });
    });
    expect((await chat.again()).said).toBe("");
    expect(chat.outcomes()).toEqual(["answered_later"]);
  });
});

describe("several messages that wait", () => {
  it("get one answer together, which knows all of them", async () => {
    const chat = shop();
    await chat.write("koi achi hoodie hai?");
    await chat.write("garam wali ho");
    await chat.write("jaldi batayein");
    expect(chat.outcomes()).toEqual(["waiting", "waiting", "waiting"]);
    chat.setAi(() => reply({ messages: ["Ji, ye dekhein."] }));
    chat.asked.length = 0;
    expect((await chat.again()).said).toContain("Ji, ye dekhein");
    expect(chat.asked).toHaveLength(1);
    expect(chat.asked[0]).toContain("koi achi hoodie hai? / garam wali ho / jaldi batayein");
    // Each is there once, and not as something that was said before as well.
    expect(chat.asked[0]!.match(/garam wali ho/g)).toHaveLength(1);
    expect(chat.outcomes()).toEqual(["answered_later", "answered_later", "answered_later"]);
  });

  it("are answered with the next message, when the AI works by then", async () => {
    const chat = shop();
    await chat.write("koi achi hoodie hai?");
    chat.setAi(() => reply({ messages: ["Ji, ye dekhein."] }));
    chat.asked.length = 0;
    expect((await chat.write("hello?")).said).toContain("Ji, ye dekhein");
    expect(chat.asked[0]).toContain("koi achi hoodie hai? / hello?");
    expect(chat.outcomes()).toEqual(["answered_later"]);
    expect((await chat.again()).said).toBe("");
  });

  it("introduce the bot to someone new", async () => {
    const chat = shop();
    await chat.write("koi achi hoodie hai?");
    await chat.write("black mein");
    chat.setAi(() => reply({ messages: ["Ji, ye dekhein."] }));
    expect((await chat.again()).said).toMatch(/automated assistant/);
  });

  it("are answered one picture at a time", async () => {
    const chat = shop();
    await chat.write("ye hai?", PICTURE);
    await chat.write("aur ye?", PICTURE);
    chat.setAi(() => reply({ messages: ["Ji, ye dekhein."] }));
    chat.asked.length = 0;
    await chat.again();
    expect(chat.outcomes()).toEqual(["answered_later", "waiting"]);
    expect(chat.asked.at(-1)).toContain("ye hai?");
    expect(chat.asked.at(-1)).not.toContain("aur ye?");
    await chat.again();
    expect(chat.outcomes()).toEqual(["answered_later", "answered_later"]);
  });
});

describe("the messages that wait, in the database", () => {
  it("are answered by one only, and again when that one never finished", async () => {
    const chat = shop();
    await chat.write("koi achi hoodie hai?");
    const [one, other] = await Promise.all([chat.store.takeNext(CUSTOMER), chat.store.takeNext(CUSTOMER)]);
    expect([one, other].filter(Boolean)).toHaveLength(1);
    expect(await chat.store.chats()).toEqual([]);
    chat.pass(2 * MINUTE);
    expect(await chat.store.chats()).toEqual([CUSTOMER]);
    expect((await chat.store.takeNext(CUSTOMER))?.turn).toHaveLength(1);
  });

  it("are given up after a day", async () => {
    const chat = shop();
    await chat.write("koi achi hoodie hai?");
    chat.pass(25 * 60 * MINUTE);
    expect(await chat.store.chats()).toEqual([]);
    expect(chat.outcomes()).toEqual(["waited_too_long"]);
  });

  it("put a chat that was tried less often first", async () => {
    const chat = shop();
    await chat.write("koi achi hoodie hai?");
    await chat.again();
    const other = "920000000002@c.us";
    await chat.store.keep({ conversationId: "c2", message: { ...chat.message("salam"), chatId: other }, promptVersion: "1", errorCode: "agent_timeout", attempts: [], latencyMs: 1 });
    expect(await chat.store.chats()).toEqual([other, CUSTOMER]);
  });

  it("are told to the team once, when a customer has waited a while", async () => {
    const chat = shop();
    await chat.write("koi achi hoodie hai?");
    chat.pass(4 * MINUTE);
    expect(await chat.store.toTellTeam()).toEqual([]);
    chat.pass(2 * MINUTE);
    expect(await chat.store.toTellTeam()).toEqual([{ chatId: CUSTOMER, name: "Ali", phone: "920000000001" }]);
    expect(await chat.store.toTellTeam()).toEqual([]);
    // Another one of theirs, half an hour later: the team knows by then only of the first.
    await chat.write("hello?");
    chat.pass(10 * MINUTE);
    expect(await chat.store.toTellTeam()).toEqual([]);
    chat.pass(25 * MINUTE);
    expect(await chat.store.toTellTeam()).toHaveLength(1);
  });
});

describe("will the AI answer later?", () => {
  it("yes at a limit, when overloaded, slow or out of reach; no with a wrong key, no credit or a refusal", () => {
    for (const error of [new GeminiError("", "http", 429), new GeminiError("", "http", 503), new GeminiError("", "timeout"), new GeminiError("", "network"), new GeminiError("", "empty")]) expect(willAnswerLater(error)).toBe(true);
    for (const error of [new GeminiError("", "http", 401), new GeminiError("", "http", 403), new GeminiError("", "blocked"), new AgentRejectedError([]), new Error("x")]) expect(willAnswerLater(error)).toBe(false);
    // One of two keys is wrong, the other only used up.
    expect(willAnswerLater(new GeminiError("", "http", 403), ["writer 429 daily quota 80ms", "writer 403 90ms"])).toBe(true);
  });

  it("leaves it alone for longer when the limit of the day is reached", () => {
    expect(pauseAfter(1, ["writer 503 900ms"])).toBe(30_000);
    expect(pauseAfter(1, ["writer 429 90ms"])).toBe(65_000);
    expect(pauseAfter(1, ["writer 429 daily quota 90ms", "lite 429 daily quota 90ms"])).toBe(10 * MINUTE);
    expect(pauseAfter(99, [])).toBe(5 * MINUTE);
  });
});

describe("messages as one", () => {
  const message = (text: string | undefined, more: Partial<InboundMessage> = {}): InboundMessage => ({ eventId: text ?? "x", messageId: text ?? "x", chatId: CUSTOMER, occurredAt: "2026-09-28T16:00:00.000Z", type: "text", text, ...more });

  it("keep the first one's time, everybody's words and the picture", () => {
    const one = joined([message("ye hai?", PICTURE), message("black mein", { occurredAt: "2026-09-28T16:05:00.000Z", spoken: true, quoted: ["BDG Hoodie"] })]);
    expect(one).toMatchObject({ eventId: "black mein", occurredAt: "2026-09-28T16:00:00.000Z", type: "image", text: "ye hai?\nblack mein", media: PICTURE.media, spoken: true, quoted: ["BDG Hoodie"] });
    expect(turnsOf([message("a"), message("b", PICTURE), message("c"), message("d", PICTURE)].map((each) => ({ message: each }))).map((turn) => turn.length)).toEqual([3, 1]);
  });
});

describe("the alert to the team", () => {
  it("says who waits, why, and what happens when they reply", () => {
    expect(waitingAlert([{ name: "Ali", phone: "920000000001" }], "https://shop.example")).toBe(
      "⏳ A customer waits for an answer: the bot's AI (Gemini) has reached its limit or is overloaded.\n\n• Ali, +920000000001\n\nThe bot answers them by itself once the AI works again. If you reply to one first, it leaves that chat to you.\n\nhttps://shop.example/admin/conversations",
    );
    expect(waitingAlert(Array.from({ length: 12 }, () => ({ name: null, phone: null })))).toContain("and 2 more");
  });
});
