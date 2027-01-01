export type ConversationState = "bot_active" | "handoff_requested" | "human_active";

// What the team sees of a chat: it needs their reply, the bot is off because they look after it, or the bot answers.
export type ChatGroup = "reply" | "off" | "on";

type Request = { accepted_at: string | null; resolved_at: string | null };
type Chat = { state: ConversationState; handoffs: Request[]; lastFrom: "inbound" | "outbound" | null };

// The bot keeps answering until a person takes over: a request alone ("handoff_requested") doesn't silence it.
export const isBotOn = (state: ConversationState): boolean => state !== "human_active";

// A request counts until somebody of the team has written. After that it's the customer's turn, until they write again:
// with the bot off nobody else answers them.
export function groupOf({ state, handoffs, lastFrom }: Chat): ChatGroup {
  if (state === "bot_active") return "on";
  if (state === "handoff_requested" || lastFrom === "inbound") return "reply";
  return handoffs.some((request) => !request.resolved_at && !request.accepted_at) ? "reply" : "off";
}

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", year: "numeric" });
const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" });
const DAY_MS = 24 * 60 * 60 * 1_000;

// "Today", "Yesterday", "28 Dec", "28 Dec 2026", as it is in Pakistan.
export function dayOf(iso: string, now: Date): string {
  const day = DAY.format(new Date(iso));
  if (day === DAY.format(now)) return "Today";
  if (day === DAY.format(new Date(now.getTime() - DAY_MS))) return "Yesterday";
  const year = day.slice(-5);
  return DAY.format(now).endsWith(year) ? day.slice(0, -5) : day;
}

// "5:05 pm"
export const clockOf = (iso: string): string => TIME.format(new Date(iso)).toLowerCase().replace(/\s/g, " ");

export type Day<T> = { day: string; messages: T[] };

export function byDay<T extends { occurredAt: string }>(messages: T[], now: Date): Day<T>[] {
  const days: Day<T>[] = [];
  for (const message of messages) {
    const day = dayOf(message.occurredAt, now);
    const last = days.at(-1);
    if (last?.day === day) last.messages.push(message);
    else days.push({ day, messages: [message] });
  }
  return days;
}

// A message that is still on its way after this long may have arrived or not: nobody knows.
const SENDING_MS = 2 * 60_000;

export function deliveryNote(state: "pending" | "sent" | "failed" | null, occurredAt: string, now: Date): { text: string; bad: boolean } | null {
  if (state === "failed") return { text: "Not delivered", bad: true };
  if (state !== "pending") return null;
  return now.getTime() - new Date(occurredAt).getTime() < SENDING_MS ? { text: "Sending…", bad: false } : { text: "May not have arrived", bad: true };
}
