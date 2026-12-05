"use server";

import { revalidatePath } from "next/cache";
import type { PostgrestError } from "@supabase/supabase-js";
import { requireAdmin } from "@/auth/admin";
import { isMissingSchema } from "@/catalog/repository";
import { sendGatewayMessage } from "@/gateway/admin-client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { getOrder } from "@/orders/admin-queries";
import { PACKING_MIGRATION } from "@/orders/history";
import { customerUpdateText, type OrderUpdateKind } from "@/orders/notifications";
import { forgetStoreCatalog } from "@/storefront/catalog";
import type { ActionState } from "../products/actions";

function refresh(orderId: string) {
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin", "layout");
  // Confirming and cancelling change stock, which the store shows.
  forgetStoreCatalog();
}

function describeRpcError(error: PostgrestError): string {
  const message = error.message ?? "";
  if (message.startsWith("insufficient_stock")) return `Not enough stock for ${message.replace(/^insufficient_stock:\s*/, "")}. Update the stock or cancel the order.`;
  if (message.startsWith("order_not_placed")) return "This order isn't waiting for confirmation any more.";
  if (message.startsWith("invalid_transition")) return "That step doesn't fit the order's current status.";
  if (message.startsWith("order_not_cancellable")) return "Delivered or already cancelled orders can't be cancelled.";
  if (message.startsWith("order_not_found")) return "Order not found.";
  if (error.code === "PGRST202") return "The database is missing the order functions. Apply migration 202609290003_orders.sql.";
  // The database doesn't know the Packed status yet.
  if (error.code === "22P02" && message.includes("packed")) return `Packing needs the database migration ${PACKING_MIGRATION}. Apply it in Supabase first.`;
  if (error.code === "42501") return "Not allowed.";
  console.error("Order update failed", { code: error.code, message });
  return "Could not update the order.";
}

// Tells the customer on WhatsApp and keeps the message in their chat history. Returns a note for the owner, and why
// nothing was sent.
async function notifyCustomer(orderId: string, kind: OrderUpdateKind, extra?: string): Promise<{ sent: boolean; note: string; reason?: string }> {
  const order = await getOrder(orderId);
  if (!order?.chatId) return { sent: false, note: "The customer wasn't messaged: no WhatsApp number found.", reason: "No WhatsApp number found." };
  const text = customerUpdateText(kind, { number: order.number, name: order.customerName, language: order.language, extra });
  // Messages can only be written with the service role (after requireAdmin). Stored first, so history shows it.
  // Stored as the shop's automated side ("agent"), not "human": a "human" message means the owner took the chat
  // over, which would make the bot drop a reply it's preparing for this customer.
  const service = createSupabaseServiceClient();
  // A website order has no chat to keep it in.
  const { data: row } = order.conversationId
    ? await service
        .from("messages")
        .insert({ conversation_id: order.conversationId, direction: "outbound", source: "agent", content_type: "text", text_content: text, delivery_state: "pending", occurred_at: new Date().toISOString() })
        .select("id")
        .single<{ id: string }>()
    : { data: null };
  const result = await sendGatewayMessage(order.chatId, text);
  if (row) {
    const update = result.ok
      ? { delivery_state: "sent", provider_message_id: result.providerMessageId || null }
      : result.reason === "unsure"
        ? null
        : { delivery_state: "failed" };
    if (update) await service.from("messages").update(update).eq("id", row.id);
  }
  return result.ok ? { sent: true, note: "The customer was told on WhatsApp." } : { sent: false, note: `The customer wasn't messaged: ${result.error}`, reason: result.error };
}

// Notes in the order's history whether the customer heard about this step: website customers' messages aren't kept
// anywhere else. Skipped until the history migration is applied.
async function recordNotice(orderId: string, kind: OrderUpdateKind, notified: { sent: boolean; reason?: string }) {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("record_order_notice", { p_order_id: orderId, p_update: kind, p_sent: notified.sent, p_error: notified.reason ?? null });
  if (error && !isMissingSchema(error)) console.error("Recording the customer message failed", { code: error.code, message: error.message });
}

async function finish(orderId: string, done: string, notify: boolean, kind: OrderUpdateKind, extra?: string): Promise<ActionState> {
  refresh(orderId);
  if (!notify) return { message: done };
  const notified = await notifyCustomer(orderId, kind, extra);
  await recordNotice(orderId, kind, notified);
  refresh(orderId);
  return notified.sent ? { message: `${done} ${notified.note}` } : { error: `${done} ${notified.note}` };
}

export async function confirmOrder(orderId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin("orders");
  const supabase = await createSupabaseServerClient();
  // Atomic in the database: takes the stock for every line, or nothing.
  const { error } = await supabase.rpc("confirm_order", { p_order_id: orderId });
  if (error) return { error: describeRpcError(error) };
  return finish(orderId, "Order confirmed and stock taken.", formData.get("notify") === "on", "confirmed");
}

// Packing is an extra step between confirming and shipping; it can be skipped.
export async function markPacked(orderId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin("orders");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("advance_order", { p_order_id: orderId, p_status: "packed" });
  if (error) return { error: describeRpcError(error) };
  return finish(orderId, "Marked as packed.", formData.get("notify") === "on", "packed");
}

export async function markShipped(orderId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin("orders");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("advance_order", { p_order_id: orderId, p_status: "shipped" });
  if (error) return { error: describeRpcError(error) };
  const tracking = String(formData.get("extra") ?? "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (tracking) {
    // Kept on the order (the customer's page shows it) once the packing migration is applied; before that it only
    // goes in the message. Staff save it through set_order_tracking; before the roles migration the owner saves it
    // directly.
    let { error: trackingError } = await supabase.rpc("set_order_tracking", { p_order_id: orderId, p_tracking: tracking });
    if (trackingError?.code === "PGRST202") ({ error: trackingError } = await supabase.from("orders").update({ tracking_number: tracking }).eq("id", orderId));
    if (trackingError && !isMissingSchema(trackingError)) console.error("Saving the tracking number failed", { code: trackingError.code, message: trackingError.message });
  }
  return finish(orderId, "Marked as shipped.", formData.get("notify") === "on", "shipped", tracking || undefined);
}

export async function markDelivered(orderId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin("orders");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("advance_order", { p_order_id: orderId, p_status: "delivered" });
  if (error) return { error: describeRpcError(error) };
  return finish(orderId, "Marked as delivered.", formData.get("notify") === "on", "delivered");
}

export async function cancelOrder(orderId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin("orders");
  const reason = String(formData.get("extra") ?? "").trim().slice(0, 300);
  const supabase = await createSupabaseServerClient();
  // Gives back stock that was taken at confirmation.
  const { error } = await supabase.rpc("cancel_order", { p_order_id: orderId, p_reason: reason });
  if (error) return { error: describeRpcError(error) };
  return finish(orderId, "Order cancelled.", formData.get("notify") === "on", "cancelled", reason || undefined);
}

export async function saveOrderNote(orderId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin("orders");
  const note = String(formData.get("note") ?? "").trim().slice(0, 2000);
  const supabase = await createSupabaseServerClient();
  // Staff save it through set_order_note; before the roles migration the owner saves it directly.
  const { data: saved, error } = await supabase.rpc("set_order_note", { p_order_id: orderId, p_note: note });
  if (error?.code === "PGRST202") {
    const { data, error: updateError } = await supabase.from("orders").update({ internal_note: note || null }).eq("id", orderId).select("id");
    if (updateError || !data?.length) return { error: "Could not save the note." };
  } else if (error || saved !== true) {
    if (error) console.error("Saving an order note failed", { code: error.code, message: error.message });
    return { error: "Could not save the note." };
  }
  refresh(orderId);
  return { message: "Note saved." };
}

// Who sent the customer: set by the store for website orders, or by hand (a WhatsApp customer who says
// "I saw it on Ayesha's page"). An empty choice takes the credit away.
export async function creditOrder(orderId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const chosen = String(formData.get("influencerId") ?? "");
  if (chosen && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(chosen)) return { error: "Choose someone from the list." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("orders").update({ influencer_id: chosen || null }).eq("id", orderId).select("id");
  if (error) {
    // 23503: the influencer was deleted meanwhile.
    if (error.code === "23503") return { error: "That influencer no longer exists. Reload the page." };
    console.error("Crediting an order failed", { code: error.code, message: error.message });
    return { error: "Could not save who sent this order." };
  }
  if (!data?.length) return { error: "Order not found." };
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/influencers", "layout");
  return { message: chosen ? "Credited." : "Credit removed." };
}
