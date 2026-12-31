"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/auth/admin";
import type { ActionState } from "@/components/admin/form-status";
import { sendGatewayMessage } from "@/gateway/admin-client";
import { NOTE_CHANGED, noteToSave } from "@/lib/note-text";
import { normalizePhone } from "@/lib/phone";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { collectedOf, whatsappLink, type AdminOrder } from "@/orders/admin-order";
import { getOrder, loadPieces } from "@/orders/admin-queries";
import { rupeesFrom } from "@/orders/money";
import { STEPS, UPDATES, type Step } from "@/orders/next";
import { teamNote } from "@/orders/notes";
import { cleanText, isHeld, MAX_NOTE, orderTotal } from "@/orders/order";
import { accept, cancel, changeDetails, changeSize, changeTracking, collect, deliver, dispatch, MOVED_ON, saveTeamNote, settle, sizeIsThere, sizeStillOpen, takeUpAgain, trackingFrom, withReceipt, type Outcome } from "@/orders/steps";
import { settleRequest, tellThem, type Told } from "@/orders/tell";
import { sizeFound } from "@/orders/texts";
import { updateFor, withNewSize, type Notice } from "@/orders/updates";
import { offersCashFor, shopStatus } from "@/shop/settings";
import { loadShopSettings } from "@/shop/settings-store";
import { forgetStoreCatalog } from "@/storefront/catalog";

// `whatsapp`: a link with the message in it, when the customer wasn't told: the owner can send it by hand.
export type StepState = ActionState & { whatsapp?: string };

const GONE = "This order isn't there any more.";
const CHANGED = "Something about this order has changed since you opened it. Look at it once more.";
const MAX_REASON = 300;

// What the owner looked at must still be so: the customer may have paid, moved or changed their mind since. The page
// shows it then, and the owner decides again.
function isAsSeen(order: AdminOrder, seen: unknown): boolean {
  const same = seen === order.updatedAt;
  if (!same) refresh(order);
  return same;
}

function refresh(order: AdminOrder) {
  // What is set aside for orders isn't for sale on the website.
  forgetStoreCatalog();
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${order.id}`);
  if (order.conversationId) revalidatePath(`/admin/conversations/${order.conversationId}`);
  revalidatePath("/admin", "layout");
}

const DONE: Record<Exclude<Step, "bill" | "accept">, string> = {
  dispatch: "Marked as dispatched.",
  tracking: "Tracking ID saved.",
  deliver: "Marked as delivered.",
  collect: "Noted: you have the cash.",
  cancel: "Order cancelled.",
  reopen: "Taken up again.",
};

// `order`: with what has arrived for it. `status`: where it stood until then.
function accepted(order: AdminOrder, status: AdminOrder["status"]): string {
  const rest = `The courier collects ${collectedOf(order)}.`;
  if (status === "draft" || status === "placed") return order.cod ? `Order confirmed. ${rest}` : "Marked as paid.";
  return `Saved. ${order.cod ? rest : "It's paid."}`;
}

// What the team reads after a step, also whether the customer knows of it. `text`: what they were to be told.
function result(order: AdminOrder, done: string, text: string | null, told: Told | null, remark?: string): StepState {
  if (text && told?.sent === false) {
    const missed = told.unsure ? "The customer may not have been told" : "The customer wasn't told";
    return { error: [done, `${missed}: ${told.why}`, remark].filter(Boolean).join(" "), whatsapp: whatsappLink(order, text) ?? undefined };
  }
  const all = [done, told && "The customer was told on WhatsApp."].filter(Boolean).join(" ");
  return remark ? { error: `${all} ${remark}` } : { message: all };
}

// Every step of an order goes through here, so that the page keeps one result to show whatever the next step is.
export async function moveOrder(orderId: string, _previous: StepState, formData: FormData): Promise<StepState> {
  await requireAdmin();
  const step = z.enum(STEPS).safeParse(formData.get("step")).data;
  const order = step && (await getOrder(orderId));
  if (!order) return { error: GONE };

  if (!isAsSeen(order, formData.get("seen"))) return { error: CHANGED };
  if (step === "bill") return sendAccounts(order);

  const client = await createSupabaseServerClient();
  const now = new Date();
  const typed = (field: string) => String(formData.get(field) ?? "");
  const tracking = trackingFrom(typed("tracking"));
  const reason = cleanText(typed("reason"), MAX_REASON) ?? "";
  const received = rupeesFrom(typed("received"));
  if ((step === "dispatch" || step === "tracking") && !tracking) return { error: "Write the courier and the tracking ID first." };
  if (step === "accept" && received === null) return { error: "Write how much has arrived in your account, in rupees. Write 0 if nothing has." };

  const take: Record<Exclude<typeof step, "bill">, () => Promise<Outcome>> = {
    accept: () => accept(client, order, received!, now),
    dispatch: () => dispatch(client, order, tracking!, now),
    tracking: () => changeTracking(client, order.id, tracking!),
    deliver: () => deliver(client, order.id, now),
    collect: () => collect(client, order, now),
    cancel: () => cancel(client, order, reason, now),
    reopen: () => takeUpAgain(client, order, now),
  };
  const { error, remark } = await take[step]();
  if (error) {
    // The page may be older than the order.
    refresh(order);
    return { error };
  }

  // What they read goes by the order as it is now.
  const after = step === "accept" ? withReceipt(order, received!, now) : { ...order, tracking: tracking ?? order.tracking };
  // Of these two the customer hears nothing.
  const quiet = step === "reopen" || step === "collect";
  const text = quiet || formData.get("notify") !== "on" ? null : updateFor(UPDATES[step], after, order.language, reason);
  const told = quiet || !text ? null : await tell(order, UPDATES[step], text);
  refresh(order);
  return result(order, step === "accept" ? accepted(after, order.status) : DONE[step], text, told, remark);
}

// The size they asked for is on the shelf: only now the bot tells them where to pay.
async function sendAccounts(order: AdminOrder): Promise<StepState> {
  const shop = await loadShopSettings(createSupabaseServiceClient());
  if (!shop.paymentAccounts) return { error: "Write your account numbers under Shop info first." };
  const client = await createSupabaseServerClient();
  const { error } = isHeld(order) ? await sizeIsThere(client, order) : { error: MOVED_ON };
  const told = error ? null : await tell(order, "billed", sizeFound(order, shop.paymentAccounts, order.language, shopStatus(shop, new Date()), offersCashFor(orderTotal(order), shop)));
  // When nobody knows whether they have arrived, the page doesn't offer to send them twice.
  if (told?.sent === false && !told.unsure) await sizeStillOpen(client, order);
  refresh(order);
  if (error) return { error };
  if (told?.sent !== false) return { message: "They have your account numbers now." };
  return { error: told.unsure ? `They may not have your account numbers yet: ${told.why}` : `They weren't sent: ${told.why} Please send them your account numbers in WhatsApp yourself.` };
}

async function tell(order: AdminOrder, update: Notice, text: string): Promise<Told> {
  const told = await tellThem(createSupabaseServiceClient(), order, text, sendGatewayMessage);
  const client = await createSupabaseServerClient();
  const { error } = await client.rpc("record_order_notice", { p_order_id: order.id, p_update: update, p_sent: told.sent, p_error: told.sent ? null : told.why });
  if (error) console.error("That a customer was told isn't in the order's history", { orderId: order.id, code: error.code, message: error.message });
  if (told.sent) await settleRequest(client, order, update);
  return told;
}

// Another size for one of the pieces.
export async function changePieceSize(orderId: string, _previous: StepState, formData: FormData): Promise<StepState> {
  await requireAdmin();
  const order = await getOrder(orderId);
  if (!order) return { error: GONE };
  if (!isAsSeen(order, formData.get("seen"))) return { error: CHANGED };
  const piece = Number(formData.get("piece"));
  const size = (await loadPieces(order))[piece]?.sizes.find((other) => other.size === formData.get("size"));
  const { error, remark } = size ? await changeSize(await createSupabaseServerClient(), order, piece, size, new Date()) : { error: "That size isn't there any more. The page now shows those that are.", remark: undefined };
  if (error || !size) {
    refresh(order);
    return { error };
  }
  const text = formData.get("notify") === "on" ? withNewSize(order.number, order.lines[piece]!.name, size.size, order.language) : null;
  const told = text ? await tell(order, "changed", text) : null;
  refresh(order);
  return result(order, `Changed to size ${size.size}.`, text, told, remark);
}

// What they asked for has its answer, in the chat or by phone.
export async function markAnswered(orderId: string, seen: string): Promise<ActionState> {
  await requireAdmin();
  const order = await getOrder(orderId);
  if (!order) return { error: GONE };
  if (!isAsSeen(order, seen)) return { error: CHANGED };
  const client = await createSupabaseServerClient();
  const { error } = await settle(client, order, new Date());
  if (!error) await settleRequest(client, order, "settled");
  refresh(order);
  return error ? { error } : { message: "Noted." };
}

export async function saveOrderDetails(orderId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const order = await getOrder(orderId);
  if (!order) return { error: GONE };
  if (!isAsSeen(order, formData.get("seen"))) return { error: CHANGED };
  const typed = (field: "name" | "phone" | "address" | "city" | "note", max: number) => cleanText(String(formData.get(field) ?? ""), max);
  const [name, number, address, city, note] = [typed("name", 120), typed("phone", 20), typed("address", 400), typed("city", 80), typed("note", MAX_NOTE)];
  const phone = number && normalizePhone(number);
  if (number && !phone) return { error: "That isn't a mobile number. Write it like 0300 1234567." };
  if (address && address.length < 5) return { error: "That address is too short for the courier." };
  if (city && city.length < 2) return { error: "Write the city's whole name." };
  // The courier needs all of it once the order is with the team.
  if (order.status !== "draft" && !(name && phone && address && city)) return { error: "The courier needs the name, phone, address and city." };
  const { error } = await changeDetails(await createSupabaseServerClient(), orderId, { name, phone, address, city, note });
  if (error) return { error };
  refresh(order);
  return { message: "Saved." };
}

export async function saveOrderNote(orderId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const order = await getOrder(orderId);
  if (!order) return { error: GONE };
  const note = noteToSave(formData, teamNote(order));
  const { error } = note === null ? { error: NOTE_CHANGED } : await saveTeamNote(await createSupabaseServerClient(), order, note);
  refresh(order);
  return error ? { error } : { message: "Note saved." };
}
