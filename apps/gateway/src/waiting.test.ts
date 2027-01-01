import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrainClient } from "./brain-client.js";
import { MessageProcessor } from "./processor.js";
import { BrainRequestError } from "./retry.js";
import type { SessionSnapshot, TransportMessage, WhatsAppTransport } from "./transport.js";
import { WaitingAnswers } from "./waiting.js";

const ALI = "920000000001@c.us";
const SARA = "920000000002@c.us";
const MINUTE = 60_000;
const logger = { warn: vi.fn(), error: vi.fn() };

beforeEach(() => {
  vi.useFakeTimers();
  logger.warn.mockClear();
});
afterEach(() => void vi.useRealTimers());

describe("asking for the answers that waited", () => {
  function clock({ chats = [] as string[][], waits = {} as Record<string, number | undefined>, ready = () => true } = {}) {
    const asked: string[] = [];
    const brain = { waitingChats: vi.fn(async () => chats.shift() ?? []) };
    const processor = {
      answerWaiting: async (chatId: string) => {
        asked.push(chatId);
        return waits[chatId];
      },
    };
    const waiting = new WaitingAnswers(brain, processor, { ready, logger });
    return { asked, brain, waiting };
  }

  it("starts soon after the gateway, as somebody may have waited since before", async () => {
    const { asked, brain, waiting } = clock({ chats: [[ALI, SARA]] });
    waiting.start();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(asked).toEqual([ALI, SARA]);
    // Nobody left: it hardly asks any more.
    await vi.advanceTimersByTimeAsync(9 * MINUTE);
    expect(brain.waitingChats).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * MINUTE);
    expect(brain.waitingChats).toHaveBeenCalledTimes(2);
  });

  it("asks as soon as the brain says, and leaves the others alone while the AI still can't", async () => {
    const waits: Record<string, number | undefined> = { [ALI]: 65_000 };
    const { asked, waiting } = clock({ chats: [[ALI, SARA], [SARA, ALI]], waits });
    waiting.start();
    waiting.askIn(5_000);
    // Never later than it was going to.
    waiting.askIn(10_000);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked).toEqual([ALI]);
    waits[ALI] = undefined;
    await vi.advanceTimersByTimeAsync(64_000);
    expect(asked).toEqual([ALI]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(asked).toEqual([ALI, SARA, ALI]);
  });

  it("waits for WhatsApp, copes with a website that fails or is older, and stops", async () => {
    let connected = false;
    const { brain, waiting } = clock({ ready: () => connected });
    waiting.start();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(brain.waitingChats).not.toHaveBeenCalled();
    connected = true;
    brain.waitingChats.mockRejectedValueOnce(new BrainRequestError("down", 500)).mockRejectedValueOnce(new BrainRequestError("not found", 404));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(brain.waitingChats).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    waiting.stop();
    waiting.askIn(0);
    await vi.advanceTimersByTimeAsync(60 * MINUTE);
    expect(brain.waitingChats).toHaveBeenCalledTimes(2);
  });
});

// A brain whose AI is down until `works`: messages wait, and nobody can listen to voice notes.
function gateway() {
  const ai = { works: false };
  const turns: Record<string, unknown>[] = [];
  const reports: unknown[] = [];
  const sent: string[] = [];
  const typing: string[] = [];
  let listened = 0;
  let sequence = 0;
  const say = (text: string) => [{ actionId: `00000000-0000-4000-8000-${String(++sequence).padStart(12, "0")}`, recipientChatId: ALI, type: "text", text }];
  const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;
  const brain = new BrainClient({
    baseUrl: "https://brain.example.com",
    hmacSecret: "a-secret-long-enough-for-production-use",
    timeoutMs: 1_000,
    fetchImplementation: (async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (url.endsWith("/voice")) {
        listened += 1;
        return json(ai.works ? { said: "hoodie hai?" } : { said: null, waitMs: 65_000 });
      }
      if (url.endsWith("/deliveries")) {
        reports.push(...body.acknowledgements);
        return json({ updated: 1 });
      }
      if (url.endsWith("/owner-messages")) return json({ status: "recorded" });
      if (url.endsWith("/waiting")) return json({ eventId: body.chatId, duplicate: false, actions: ai.works ? say("waited") : [], ...(ai.works ? {} : { waitMs: 60_000 }) });
      turns.push(body);
      return json({ eventId: body.eventId, duplicate: false, actions: ai.works || body.unopened ? say(`to ${body.text ?? body.unopened}`) : [], ...(ai.works || body.unopened ? {} : { waitMs: 30_000 }) });
    }) as unknown as typeof fetch,
  });
  const transport = {
    sendText: async (_chatId: string, text: string) => {
      sent.push(text);
      return "sent";
    },
    setTyping: async (_chatId: string, on: boolean) => void typing.push(on ? "on" : "off"),
    getSessionSnapshot: (): SessionSnapshot => ({ state: "ready" }),
  } as unknown as WhatsAppTransport;
  const waits: number[] = [];
  const processor = new MessageProcessor(transport, brain, { mergeWindowMs: 0, sleep: async () => {}, logger, onWaiting: (ms) => void waits.push(ms) });
  const message = (more: Partial<TransportMessage>): TransportMessage => ({ id: `m${++sequence}`, chatId: ALI, occurredAt: "2026-09-28T12:00:00.000Z", fromMe: false, isGroup: false, ...more });
  const write = async (text: string) => {
    const done = processor.enqueue(message({ text }));
    await vi.advanceTimersByTimeAsync(10);
    await done;
  };
  const speak = async () => {
    const done = processor.enqueue(message({ voice: { mimeType: "audio/ogg", dataBase64: "T2dnUw==" } }));
    await vi.advanceTimersByTimeAsync(10);
    await done;
  };
  return { ai, turns, reports, sent, typing, waits, processor, write, speak, listened: () => listened };
}

describe("a message that waits for the AI", () => {
  it("leaves the customer without a word, not with the sorry of a website that is down", async () => {
    const { turns, sent, waits, typing, write } = gateway();
    await write("salam");
    expect(turns).toMatchObject([{ text: "salam", canWait: true }]);
    expect(sent).toEqual([]);
    expect(waits).toEqual([30_000]);
    expect(typing.at(-1)).toBe("off");
  });

  it("is answered later like any other, and not a word is shown while the AI still can't", async () => {
    const { ai, processor, sent, reports, typing } = gateway();
    expect(await processor.answerWaiting(ALI)).toBe(60_000);
    expect({ sent, typing }).toEqual({ sent: [], typing: [] });
    ai.works = true;
    expect(await processor.answerWaiting(ALI)).toBeUndefined();
    expect(sent).toEqual(["waited"]);
    expect(reports).toMatchObject([{ status: "sent" }]);
  });
});

describe("a voice note that the AI can't listen to yet", () => {
  it("is heard later, while what they type meanwhile is answered", async () => {
    const { ai, turns, sent, speak, write, listened } = gateway();
    await speak();
    expect({ turns, sent, heard: listened() }).toEqual({ turns: [], sent: [], heard: 1 });
    await vi.advanceTimersByTimeAsync(66_000);
    expect(listened()).toBe(2);
    ai.works = true;
    await write("hello?");
    expect(sent).toEqual(["to hello?"]);
    // The pause has doubled.
    await vi.advanceTimersByTimeAsync(131_000);
    expect(listened()).toBe(3);
    expect(turns.at(-1)).toMatchObject({ text: "hoodie hai?", spoken: true, eventId: "m1" });
    expect(sent).toEqual(["to hello?", "to hoodie hai?"]);
  });

  it("goes to the team after an hour, when the gateway stops, or when the owner is there already", async () => {
    const long = gateway();
    await long.speak();
    await vi.advanceTimersByTimeAsync(50 * MINUTE);
    expect(long.turns).toEqual([]);
    await vi.advanceTimersByTimeAsync(20 * MINUTE);
    expect(long.turns).toMatchObject([{ unopened: "voice" }]);
    expect(long.listened()).toBeLessThan(12);

    const stopping = gateway();
    await stopping.speak();
    await stopping.processor.drain();
    expect(stopping.turns).toMatchObject([{ unopened: "voice" }]);

    const owner = gateway();
    await owner.speak();
    await owner.processor.reportOwnerMessage({ id: "o1", chatId: ALI, alternateChatIds: [], occurredAt: "2026-09-28T12:01:00.000Z", type: "text", text: "Ji" });
    await vi.advanceTimersByTimeAsync(66_000);
    expect(owner.listened()).toBe(1);
    expect(owner.turns).toMatchObject([{ unopened: "voice" }]);
  });
});
