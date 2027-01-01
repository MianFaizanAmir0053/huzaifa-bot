import "server-only";
import { cache } from "react";
import { STILL_WAITING, WAITED } from "@/agent/waiting-store";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { timeAgo } from "@/lib/time-ago";
import { describeSentAs, previewOf, readMark } from "./sent-as";
import { groupOf, type ChatGroup, type ConversationState } from "./status";

// Chats that wait for a person, or that one has taken over.
const WITH_PERSON: readonly string[] = ["human_active", "handoff_requested"] satisfies ConversationState[];
export type LeadStatus = "new" | "contacted" | "closed";

type ContactRow = {
  whatsapp_chat_id: string;
  display_name: string | null;
  customer_name: string | null;
  location: string | null;
  preferred_language: string | null;
  // Added by migration 202609290002; absent on older databases.
  phone_number?: string | null;
};
type HandoffRow = { id: string; reason: string; requested_at: string; accepted_at: string | null; resolved_at: string | null; notification_error: string | null };
type LeadRow = { id: string; status: LeadStatus; interested_product_ids: string[]; customer_name: string | null; location: string | null; handoff_reason: string | null };
type MessageRow = {
  id: string;
  direction: "inbound" | "outbound";
  source: "customer" | "agent" | "human" | "system";
  content_type: "text" | "image";
  text_content: string | null;
  media_path: string | null;
  delivery_state: "pending" | "sent" | "failed" | null;
  occurred_at: string;
};

// One chat in the list. Times are words already ("5 min ago"): the list runs in the browser too, where the clock differs.
export type ChatSummary = {
  id: string;
  name: string;
  phone: string | null;
  group: ChatGroup;
  // Why the customer waits for a person, while they do.
  reason: string | null;
  // The bot's answer waits for the AI, and nobody has replied meanwhile.
  waitsForAi: boolean;
  preview: string | null;
  from: "customer" | "bot" | "team" | null;
  at: string;
  ago: string;
};

export function contactPhone(contact: ContactRow): string | null {
  return contact.phone_number || phoneFromChatId(contact.whatsapp_chat_id);
}

export function phoneFromChatId(chatId: string): string | null {
  return chatId.endsWith("@c.us") ? chatId.slice(0, -5) : null;
}

function contactLabel(contact: ContactRow): string {
  return contact.customer_name || contact.display_name || (contactPhone(contact) ? `+${contactPhone(contact)}` : "Unknown customer");
}

// The last message that is part of the chat: alerts to the owner ("system") are kept with it, but the customer never saw them.
type LastMessage = Pick<MessageRow, "direction" | "source" | "text_content" | "content_type" | "occurred_at">;
type ChatRow = { id: string; state: ConversationState; last_message_at: string; contacts: ContactRow; handoffs: HandoffRow[]; messages: LastMessage[] };

const FROM = { customer: "customer", agent: "bot", human: "team", system: "bot" } as const;
export const MAX_CHATS = 200;

async function loadChats(onlyWithPerson: boolean): Promise<ChatRow[]> {
  const supabase = await createSupabaseServerClient();
  const request = supabase
    .from("conversations")
    .select("id, state, last_message_at, contacts(*), handoffs(id, reason, requested_at, accepted_at, resolved_at, notification_error), messages(direction, source, text_content, content_type, occurred_at)")
    .neq("messages.source", "system")
    .order("last_message_at", { ascending: false })
    .order("occurred_at", { referencedTable: "messages", ascending: false })
    .limit(1, { referencedTable: "messages" })
    .limit(MAX_CHATS);
  const { data, error } = await (onlyWithPerson ? request.in("state", WITH_PERSON) : request).returns<ChatRow[]>();
  if (error) throw new Error(`Could not load conversations: ${error.message}`);
  return data;
}

// The newest chats, and every one that is with the team however old it is. `more`: there are older ones.
export async function listChats(now = Date.now()): Promise<{ chats: ChatSummary[]; more: boolean }> {
  const [newest, withPerson, forAi] = await Promise.all([loadChats(false), loadChats(true), chatsWaitingForAi().catch(() => new Set<string>())]);
  const rows = new Map([...newest, ...withPerson].map((row) => [row.id, row]));
  const chats = [...rows.values()].map((row): ChatSummary => {
    const last = row.messages[0];
    const group = groupOf({ state: row.state, handoffs: row.handoffs, lastFrom: last?.direction ?? null });
    const open = row.handoffs.filter((handoff) => !handoff.resolved_at && !handoff.accepted_at).sort((a, b) => b.requested_at.localeCompare(a.requested_at))[0];
    const at = last?.occurred_at ?? row.last_message_at;
    return {
      id: row.id,
      name: contactLabel(row.contacts),
      phone: contactPhone(row.contacts),
      group,
      reason: group === "reply" ? (open?.reason ?? null) : null,
      waitsForAi: group === "on" && forAi.has(row.id),
      preview: last ? previewOf(last) : null,
      from: last ? FROM[last.source] : null,
      at,
      ago: timeAgo(at, now),
    };
  });
  return { chats: chats.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)), more: newest.length === MAX_CHATS };
}

export type ConversationMessage = {
  id: string;
  direction: MessageRow["direction"];
  source: MessageRow["source"];
  text: string | null;
  // A voice note or video of the customer's: what the text and picture are, or that the bot couldn't open it.
  label?: string;
  unopened?: string;
  imageUrl: string | null;
  deliveryState: MessageRow["delivery_state"];
  occurredAt: string;
};

export type ConversationDetail = {
  id: string;
  state: ConversationState;
  group: ChatGroup;
  waitsForAi: boolean;
  internalNote: string | null;
  contact: ContactRow & { label: string; phone: string | null };
  lead: (LeadRow & { interestedProducts: { id: string; name: string; sku: string }[] }) | null;
  activeProduct: { id: string; name: string; sku: string } | null;
  handoffs: HandoffRow[];
  messages: ConversationMessage[];
  failedDeliveries: number;
};

export async function getConversation(conversationId: string): Promise<ConversationDetail | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("conversations")
    .select(
      "id, state, internal_note, active_product_id, contacts(*), handoffs(id, reason, requested_at, accepted_at, resolved_at, notification_error), leads(id, status, interested_product_ids, customer_name, location, handoff_reason)",
    )
    .eq("id", conversationId)
    .maybeSingle<{
      id: string;
      state: ConversationState;
      internal_note: string | null;
      active_product_id: string | null;
      contacts: ContactRow;
      handoffs: HandoffRow[];
      leads: LeadRow[] | LeadRow | null;
    }>();
  if (error) {
    if (error.code === "22P02") return null;
    throw new Error(`Could not load conversation: ${error.message}`);
  }
  if (!data) return null;

  // Newest 100, shown oldest-first.
  const [{ data: messageRows, error: messagesError }, forAi] = await Promise.all([
    supabase
      .from("messages")
      .select("id, direction, source, content_type, text_content, media_path, delivery_state, occurred_at")
      .eq("conversation_id", conversationId)
      .order("occurred_at", { ascending: false })
      .limit(100)
      .returns<MessageRow[]>(),
    chatsWaitingForAi().catch(() => new Set<string>()),
  ]);
  if (messagesError) throw new Error(`Could not load messages: ${messagesError.message}`);
  const messages = [...messageRows].reverse();

  // Customer photos live in the private bucket; hand out short-lived links only to the signed-in admin.
  const inboundPaths = messages.filter((message) => message.direction === "inbound" && message.media_path).map((message) => message.media_path!);
  const signed = new Map<string, string>();
  if (inboundPaths.length) {
    const { data: urls } = await createSupabaseServiceClient().storage.from("inbound-media").createSignedUrls(inboundPaths, 600);
    for (const entry of urls ?? []) if (entry.path && entry.signedUrl) signed.set(entry.path, entry.signedUrl);
  }

  const lead = Array.isArray(data.leads) ? (data.leads[0] ?? null) : data.leads;
  const productIds = [...new Set([...(lead?.interested_product_ids ?? []), ...(data.active_product_id ? [data.active_product_id] : [])])];
  const products = new Map<string, { id: string; name: string; sku: string }>();
  if (productIds.length) {
    const { data: rows } = await supabase.from("products").select("id, name, sku").in("id", productIds);
    for (const row of rows ?? []) products.set(row.id, row);
  }

  const group = groupOf({ state: data.state, handoffs: data.handoffs, lastFrom: messages.findLast((message) => message.source !== "system")?.direction ?? null });
  return {
    id: data.id,
    state: data.state,
    group,
    waitsForAi: group === "on" && forAi.has(data.id),
    internalNote: data.internal_note,
    contact: { ...data.contacts, label: contactLabel(data.contacts), phone: contactPhone(data.contacts) },
    lead: lead ? { ...lead, interestedProducts: lead.interested_product_ids.map((id) => products.get(id)).filter((product) => product !== undefined) } : null,
    activeProduct: data.active_product_id ? (products.get(data.active_product_id) ?? null) : null,
    handoffs: [...data.handoffs].sort((a, b) => b.requested_at.localeCompare(a.requested_at)),
    messages: messages.map((message) => {
      const { text, sentAs } = message.direction === "inbound" ? readMark(message.text_content) : { text: message.text_content };
      return {
        id: message.id,
        direction: message.direction,
        source: message.source,
        text,
        ...describeSentAs({ type: message.content_type, text, sentAs }),
        imageUrl: message.media_path && message.direction === "inbound" ? (signed.get(message.media_path) ?? null) : null,
        deliveryState: message.delivery_state,
        occurredAt: message.occurred_at,
      };
    }),
    failedDeliveries: messages.filter((message) => message.delivery_state === "failed").length,
  };
}

// The chats that need a reply of the team's, as in the list. Once per request: the menu, Today and the orders all ask.
export const waitingChatIds = cache(async (): Promise<Set<string>> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("conversations")
    .select("id, state, handoffs(accepted_at, resolved_at), messages(direction)")
    .in("state", WITH_PERSON)
    .neq("messages.source", "system")
    .order("last_message_at", { ascending: false })
    .order("occurred_at", { referencedTable: "messages", ascending: false })
    .limit(1, { referencedTable: "messages" })
    .limit(MAX_CHATS)
    .returns<{ id: string; state: ConversationState; handoffs: Pick<HandoffRow, "accepted_at" | "resolved_at">[]; messages: Pick<MessageRow, "direction">[] }[]>();
  if (error) throw new Error(`Could not count the chats that wait: ${error.message}`);
  return new Set(data.filter((row) => groupOf({ ...row, lastFrom: row.messages[0]?.direction ?? null }) === "reply").map((row) => row.id));
});

export async function countNeedingHuman(): Promise<number> {
  return (await waitingChatIds()).size;
}

// Chats whose answer waits until the AI works again (agent/waiting.ts). Once per request, as above.
export const chatsWaitingForAi = cache(async (): Promise<Set<string>> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("agent_runs")
    .select("conversation_id, conversations!inner(state)")
    .in("outcome", STILL_WAITING)
    .neq("conversations.state", "human_active" satisfies ConversationState)
    .limit(1_000)
    .returns<{ conversation_id: string }[]>();
  if (error) throw new Error(`Could not load the chats that wait for the AI: ${error.message}`);
  return new Set(data.map((row) => row.conversation_id));
});

// `waited`: messages that had to wait for the AI, answered by now or not.
export type RecentProblems = { failedDeliveries: number; aiErrors: number; waited: number; throttled: number };

// Last 24h of things the owner should know about: replies that didn't send and AI calls that failed.
export async function getRecentProblems(): Promise<RecentProblems> {
  const supabase = await createSupabaseServerClient();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1_000).toISOString();
  const [failed, aiErrors, waited, throttled] = await Promise.all([
    supabase.from("messages").select("id", { count: "exact", head: true }).eq("delivery_state", "failed").gte("created_at", since),
    supabase.from("agent_runs").select("id", { count: "exact", head: true }).not("error_code", "is", null).not("outcome", "in", `(${WAITED.join()})`).gte("created_at", since),
    supabase.from("agent_runs").select("id", { count: "exact", head: true }).in("outcome", WAITED).gte("created_at", since),
    supabase.from("agent_runs").select("id", { count: "exact", head: true }).eq("outcome", "throttled").gte("created_at", since),
  ]);
  return { failedDeliveries: failed.count ?? 0, aiErrors: aiErrors.count ?? 0, waited: waited.count ?? 0, throttled: throttled.count ?? 0 };
}
