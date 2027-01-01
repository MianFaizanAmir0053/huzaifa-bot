import type { InboundMessage } from "@huzaifa/contracts";
import { GeminiError } from "../ai/gemini";
import type { IngestResult } from "../catalog/repository";

// What a customer asks while the AI can't answer (its limit is reached, or it is overloaded) waits until it can, instead
// of getting a ready-made reply. The gateway asks again from time to time; once somebody of the team has written in the
// chat, the bot leaves it to them.

// A message that waits, as it came in.
export type Waiting = { id: string; messageId: string | null; message: InboundMessage; tries: number; since: string };

// One turn of a chat's waiting messages, taken by whoever answers it now. `later`: the chat's other ones, which come after
// it and say nothing to it yet.
export type Taken = { turn: Waiting[]; later: (string | null)[] };

export type Held = { conversationId: string; messageId?: string; message: InboundMessage; promptVersion: string; errorCode: string; attempts: readonly string[]; latencyMs: number };

export interface WaitingStore {
  // False when it couldn't be saved: it would be forgotten, so the rules answer it.
  keep(held: Held): Promise<boolean>;
  // What waits in the chat and belongs with a new message. Nothing once the team has written there.
  takeWith(conversationId: string, message: InboundMessage): Promise<Taken>;
  // The chat's first turn that waits. Null when there is none (any more).
  takeNext(chatId: string): Promise<(Taken & { ingested: IngestResult }) | null>;
  // The AI still couldn't answer them.
  again(turn: readonly Waiting[], attempts: readonly string[]): Promise<void>;
  // They were answered, or the team did it.
  done(turn: readonly Waiting[], by: "bot" | "team"): Promise<void>;
  // Something went wrong: they wait on.
  giveBack(turn: readonly Waiting[]): Promise<void>;
  isWaiting(eventId: string): Promise<boolean>;
}

const BUSY_ATTEMPT = /\b(?:429|5\d\d|timeout|network|cooling down|out of time)\b/;

// Will the AI answer this later? Not when the key is wrong or it refuses the content: nobody knows when that ends, if ever.
export function willAnswerLater(error: unknown, attempts: readonly string[] = []): boolean {
  if (!(error instanceof GeminiError)) return false;
  if (error.kind === "blocked") return false;
  if (error.kind !== "http") return true;
  const status = error.status ?? 0;
  // One of several keys may be wrong while the others are only used up.
  return status === 429 || status >= 500 || attempts.some((attempt) => BUSY_ATTEMPT.test(attempt));
}

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const PAUSES_MS = [30 * SECOND, MINUTE, 2 * MINUTE, 3 * MINUTE, 5 * MINUTE];
// A limit per minute is over after one, and until then no key is tried (ai/gemini.ts).
const LIMIT_PER_MINUTE_MS = 65 * SECOND;
const LIMIT_PER_DAY_MS = 10 * MINUTE;

// How long to leave the AI alone after the `tries`th time in vain.
export function pauseAfter(tries: number, attempts: readonly string[]): number {
  const pause = PAUSES_MS[Math.min(Math.max(tries, 1), PAUSES_MS.length) - 1]!;
  const limits = attempts.filter((attempt) => /\b429\b|cooling down/.test(attempt));
  if (!limits.length) return pause;
  const allDay = attempts.every((attempt) => /daily quota|cooling down/.test(attempt)) && attempts.some((attempt) => attempt.includes("daily quota"));
  return Math.max(pause, allDay ? LIMIT_PER_DAY_MS : LIMIT_PER_MINUTE_MS);
}

// Messages that are answered together, as the gateway does with those sent one right after the other: the words up to a
// picture and after it, but never two pictures.
export function turnsOf<T extends { message: InboundMessage }>(waiting: readonly T[]): T[][] {
  const turns: T[][] = [];
  for (const one of waiting) {
    const last = turns.at(-1);
    if (last && !(one.message.media && last.some(({ message }) => message.media))) last.push(one);
    else turns.push([one]);
  }
  return turns;
}

const MAX_TEXT = 4_000;

// Several messages as one. It is as old as the first, which has waited longest.
export function joined(messages: readonly InboundMessage[]): InboundMessage {
  const last = messages.at(-1)!;
  if (messages.length === 1) return last;
  const picture = messages.findLast(({ media }) => media);
  const quoted = [...new Set(messages.flatMap((message) => message.quoted ?? []))].slice(-3);
  return {
    ...last,
    occurredAt: messages[0]!.occurredAt,
    type: picture ? "image" : "text",
    text: messages.flatMap(({ text }) => text?.trim() || []).join("\n").slice(0, MAX_TEXT) || undefined,
    media: picture?.media,
    fromVideo: picture?.fromVideo,
    spoken: messages.some(({ spoken }) => spoken) || undefined,
    unopened: messages.findLast(({ unopened }) => unopened)?.unopened,
    quoted: quoted.length ? quoted : undefined,
  };
}

// The team hears of customers who wait this long, and not again of others within half an hour.
export const TELL_TEAM_AFTER_MS = 5 * MINUTE;
export const TELL_TEAM_AGAIN_MS = 30 * MINUTE;
const MAX_NAMED = 10;

export function waitingAlert(customers: readonly { name: string | null; phone: string | null }[], adminUrl?: string): string {
  const named = customers.slice(0, MAX_NAMED).map(({ name, phone }) => `• ${[name, phone && `+${phone}`].filter(Boolean).join(", ") || "A customer"}`);
  return [
    `⏳ ${customers.length === 1 ? "A customer waits" : `${customers.length} customers wait`} for an answer: the bot's AI (Gemini) has reached its limit or is overloaded.`,
    [...named, ...(customers.length > MAX_NAMED ? [`and ${customers.length - MAX_NAMED} more`] : [])].join("\n"),
    "The bot answers them by itself once the AI works again. If you reply to one first, it leaves that chat to you.",
    adminUrl && `${adminUrl}/admin/conversations`,
  ].filter(Boolean).join("\n\n");
}
