import type { SupabaseClient } from "@supabase/supabase-js";
import type { SendResult } from "../gateway/admin-client";
import type { AdminOrder } from "./admin-order";
import { isAnswered } from "./reasons";
import type { Notice } from "./updates";

// Tells the customer in their chat that the team has moved the order on, as the bot would write it.

// `unsure`: nobody knows whether it has arrived.
export type Told = { sent: true } | { sent: false; why: string; unsure: boolean };
// As on the website in the internet until the bot runs there too.
const NOT_CONNECTED = "This website can't reach the bot yet.";

// `service`: only the service role writes messages, so callers check for the owner first.
export async function tellThem(service: SupabaseClient, order: Pick<AdminOrder, "chatId" | "conversationId">, text: string, send: (chatId: string, text: string) => Promise<SendResult>): Promise<Told> {
  const { chatId, conversationId } = order;
  if (!chatId || !conversationId) return { sent: false, why: "This order has no chat.", unsure: false };
  // In the chat's history before it goes out, and as the shop's own ("agent"): a "human" message would mean that the
  // owner has taken over the chat, and the bot would step back.
  const { data: message, error } = await service
    .from("messages")
    .insert({ conversation_id: conversationId, direction: "outbound", source: "agent", content_type: "text", text_content: text, delivery_state: "pending", occurred_at: new Date().toISOString() })
    .select("id")
    .single<{ id: string }>();
  if (error) console.error("An order update couldn't be saved in the chat", { conversationId, code: error.code, message: error.message });
  const result = await send(chatId, text);
  // Nobody knows whether an "unsure" one arrived: it stays as it is, and is never sent again by itself.
  const state = result.ok ? { delivery_state: "sent", provider_message_id: result.providerMessageId || null } : result.reason === "unsure" ? null : { delivery_state: "failed" };
  if (message && state) await service.from("messages").update(state).eq("id", message.id);
  return result.ok ? { sent: true } : { sent: false, why: result.reason === "not_configured" ? NOT_CONNECTED : result.error, unsure: result.reason === "unsure" };
}

type Waiting = { state: string; handoffs: { reason: string; resolved_at: string | null }[] };

// The chat no longer waits for a person once they are told, when all that was asked is answered by it, or once the team
// has settled what they wanted. Where the owner has taken over the chat, or something else is open, it stays with the
// owner.
export async function settleRequest(client: SupabaseClient, order: Pick<AdminOrder, "number" | "conversationId">, by: Notice | "settled"): Promise<void> {
  if (!order.conversationId) return;
  const { data } = await client.from("conversations").select("state, handoffs(reason, resolved_at)").eq("id", order.conversationId).maybeSingle<Waiting>();
  const open = data?.handoffs.filter((handoff) => !handoff.resolved_at) ?? [];
  if (data?.state !== "handoff_requested" || !open.length || !open.every(({ reason }) => isAnswered(reason, order.number, by))) return;
  const { error } = await client.rpc("resume_bot", { p_conversation_id: order.conversationId });
  if (error) console.error("A chat still waits for a person after its order was moved on", { conversationId: order.conversationId, code: error.code, message: error.message });
}
