"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/auth/admin";
import { MAX_REPLY, replyAsTeam, type Replied } from "@/conversations/reply";
import { sendGatewayMessage } from "@/gateway/admin-client";
import { NOTE_CHANGED, noteToSave } from "@/lib/note-text";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { PROOF_FILTER } from "@/orders/notes";
import type { ActionState } from "../products/actions";

function refresh(conversationId: string) {
  revalidatePath("/admin/conversations");
  revalidatePath(`/admin/conversations/${conversationId}`);
  revalidatePath("/admin", "layout");
}

// On: the bot answers again, and whatever the customer waited for counts as settled. Off: only the team answers.
export async function setBot(conversationId: string, on: boolean): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  if (on !== true) {
    const { data, error } = await supabase.from("conversations").update({ state: "human_active" }).eq("id", conversationId).select("id");
    if (error || !data?.length) {
      console.error("Turning the bot off failed", { conversationId, code: error?.code, message: error?.message });
      return { error: "The bot couldn't be turned off. Try again." };
    }
    refresh(conversationId);
    return { message: "Bot is off in this chat. You answer now." };
  }
  // Atomic in the database: resolves open handoffs and sets the chat back to bot_active.
  const { error } = await supabase.rpc("resume_bot", { p_conversation_id: conversationId });
  if (error) {
    console.error("Resume bot failed", { conversationId, code: error.code, message: error.message });
    return { error: error.code === "PGRST202" ? "Database is missing the resume_bot function. Apply the latest migration." : "The bot couldn't be turned on. Try again." };
  }
  refresh(conversationId);
  return { message: "Bot is on. It answers this customer's next message." };
}

export async function sendReply(conversationId: string, text: string): Promise<Replied> {
  await requireAdmin();
  const words = typeof text === "string" ? text.trim() : "";
  if (!words) return { sent: false, error: "Write something first." };
  if (words.length > MAX_REPLY) return { sent: false, error: `That's too long for one message. Keep it under ${MAX_REPLY} characters.` };
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("conversations").select("contacts(whatsapp_chat_id)").eq("id", conversationId).maybeSingle<{ contacts: { whatsapp_chat_id: string } | null }>();
  if (!data?.contacts) return { sent: false, error: "This chat isn't there any more." };
  const replied = await replyAsTeam(createSupabaseServiceClient(), { conversationId, chatId: data.contacts.whatsapp_chat_id }, words, sendGatewayMessage);
  refresh(conversationId);
  return replied;
}

export async function saveInternalNote(conversationId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const before = await supabase.from("conversations").select("internal_note").eq("id", conversationId).maybeSingle<{ internal_note: string | null }>();
  const note = noteToSave(formData, before.data?.internal_note ?? null);
  if (before.data && note === null) {
    refresh(conversationId);
    return { error: NOTE_CHANGED };
  }
  const { data, error } = before.error
    ? before
    : await supabase.from("conversations").update({ internal_note: note?.slice(0, 2000) || null }).eq("id", conversationId).select("id");
  if (error || !data?.length) {
    return { error: error?.code === "42703" ? "Database is missing the note column. Apply the latest migration." : "Could not save the note." };
  }
  refresh(conversationId);
  return { message: "Note saved." };
}

export async function setLeadStatus(conversationId: string, leadId: string, status: "new" | "contacted" | "closed"): Promise<ActionState> {
  await requireAdmin();
  if (!["new", "contacted", "closed"].includes(status)) return { error: "Unknown status." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("leads").update({ status }).eq("id", leadId).eq("conversation_id", conversationId).select("id");
  if (error || !data?.length) return { error: "Could not update the lead." };
  refresh(conversationId);
  return { message: `Lead marked ${status}.` };
}

// Privacy request: remove everything we hold about one customer. Deleting the contact cascades to conversations,
// messages, leads, handoffs, agent runs and orders with their items and history. Not while an order is paid or on its
// way: the parcel would lose its address, and the piece would be for sale again. The private photos are removed first.
export async function deleteCustomerData(conversationId: string): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const { data: conversation } = await supabase.from("conversations").select("contact_id").eq("id", conversationId).maybeSingle<{ contact_id: string }>();
  if (!conversation) return { error: "Conversation not found." };

  // Admin RLS allows reading but not deleting contacts, so the delete itself uses the service role after requireAdmin.
  const service = createSupabaseServiceClient();
  const { data: open, error: openError } = await service
    .from("orders")
    .select("order_number")
    .eq("contact_id", conversation.contact_id)
    .or(`status.in.(placed,confirmed,packed,shipped),and(status.eq.draft,${PROOF_FILTER})`)
    .returns<{ order_number: number }[]>();
  if (openError) return { error: "Could not check whether this customer has open orders. Nothing was removed." };
  if (open.length) {
    const numbers = open.map((order) => `#${order.order_number}`).join(", ");
    return { error: open.length === 1 ? `Order ${numbers} is still open. Deliver or cancel it first.` : `Orders ${numbers} are still open. Deliver or cancel them first.` };
  }

  const { data: conversations } = await service.from("conversations").select("id").eq("contact_id", conversation.contact_id);
  const conversationIds = (conversations ?? []).map((row) => row.id as string);
  const { data: media } = await service
    .from("messages")
    .select("media_path")
    .in("conversation_id", conversationIds)
    .eq("direction", "inbound")
    .not("media_path", "is", null);
  const paths = (media ?? []).map((row) => row.media_path as string);
  if (paths.length) {
    const { error: storageError } = await service.storage.from("inbound-media").remove(paths);
    if (storageError) return { error: "Could not delete the customer's photos. Nothing was removed." };
  }

  const { error } = await service.from("contacts").delete().eq("id", conversation.contact_id);
  if (error) return { error: "Photos were removed, but deleting the records failed. Try again." };

  revalidatePath("/admin/conversations");
  revalidatePath("/admin", "layout");
  redirect("/admin/conversations?deleted=1");
}
