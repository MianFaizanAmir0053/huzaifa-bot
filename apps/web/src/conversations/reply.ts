import type { SupabaseClient } from "@supabase/supabase-js";
import type { SendResult } from "../gateway/admin-client";

// The team's own words to a customer, written in the admin instead of on the shop's phone.

export const MAX_REPLY = 4_000;

export type Replied =
  // `warning`: it went out, or may have, but something about it needs a look.
  | { sent: true; warning?: string }
  | { sent: false; error: string };

type Chat = { conversationId: string; chatId: string };

// `service`: only the service role writes messages, so callers check for the owner first.
export async function replyAsTeam(service: SupabaseClient, { conversationId, chatId }: Chat, text: string, send: (chatId: string, text: string) => Promise<SendResult>, now = new Date()): Promise<Replied> {
  const at = now.toISOString();
  // In the chat before it goes out, as a person's: an answer that the bot is just writing is then held back.
  const { data: message, error } = await service
    .from("messages")
    .insert({ conversation_id: conversationId, direction: "outbound", source: "human", content_type: "text", text_content: text, delivery_state: "pending", occurred_at: at })
    .select("id")
    .single<{ id: string }>();
  if (error || !message) {
    console.error("A reply couldn't be saved in the chat", { conversationId, code: error?.code, message: error?.message });
    return { sent: false, error: "The database didn't answer, so nothing was sent. Try again." };
  }

  const result = await send(chatId, text);
  if (!result.ok && result.reason !== "unsure") {
    // It never went out and is still in the reply box: the chat shouldn't show it.
    await service.from("messages").delete().eq("id", message.id);
    return { sent: false, error: result.reason === "not_configured" ? "This website can't reach the bot yet. Reply in WhatsApp instead." : result.error };
  }
  // One that may have arrived stays as it is, and is never sent again by itself.
  if (result.ok) await service.from("messages").update({ delivery_state: "sent", provider_message_id: result.providerMessageId || null }).eq("id", message.id);

  // As when the team writes on the shop's phone: the bot steps back, and the customer has their answer.
  const paused = await service.from("conversations").update({ state: "human_active", last_message_at: at }).eq("id", conversationId);
  await service.from("handoffs").update({ accepted_at: at }).eq("conversation_id", conversationId).is("resolved_at", null).is("accepted_at", null);
  if (!result.ok) return { sent: true, warning: "This may not have arrived. Look in WhatsApp before you send it again." };
  return paused.error ? { sent: true, warning: "Sent, but the bot is still on in this chat. Turn it off above." } : { sent: true };
}
