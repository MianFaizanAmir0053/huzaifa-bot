import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { sizesOf } from "../catalog/last-piece";
import { listed } from "../lib/listed";
import { sizeIn } from "./holds";
import { claimedPaid, courierOwes, receivedLine, receivedPkr, settledLine, TAKEN_UP_AGAIN, unchecked, withNote, withTeamNote } from "./notes";
import { cleanText, HELD, missingDetails, orderTotal, toRows, type OrderDetails, type OrderLine, type OrderStatus, type SavedOrder } from "./order";
import { SupabaseOrderStore } from "./store";

// What the team does with an order in the admin, through the owner's own session: the database checks that it is the
// owner, and writes each step in the order's history. A step only goes through while the order still stands where it is
// taken from, so that one pressed twice, or on two phones at once, happens once.

// `error`: nothing was done. `remark`: it was, but the owner has something left to do.
export type Outcome = { error?: string; remark?: string };

export const MOVED_ON = "This order has moved on meanwhile. The page now shows how it stands.";
const FAILED = "Could not save that. Try again.";
const NEWER_OPEN = "They have a newer order in the chat that is still open. Finish or cancel that one first.";

function failed(what: string, orderId: string, error: Pick<PostgrestError, "code" | "message">): Outcome {
  console.error("A step of an order failed", { what, orderId, code: error.code, message: error.message });
  return { error: FAILED };
}

// `seen`: the order's updated_at, for a step that writes the note: the bot may have added to it since it was read.
async function move(client: SupabaseClient, orderId: string, from: readonly OrderStatus[], values: Record<string, unknown>, seen?: string): Promise<Outcome> {
  const change = client.from("orders").update(values).eq("id", orderId).in("status", [...from]);
  const { data, error } = await (seen ? change.eq("updated_at", seen) : change).select("id");
  // A chat has one open order.
  if (error?.code === "23505") return { error: NEWER_OPEN };
  if (error) return failed(String(values.status), orderId, error);
  return data.length ? {} : { error: MOVED_ON };
}

async function mark(client: SupabaseClient, orderId: string, from: string, to: string): Promise<Outcome> {
  const { data, error } = await client.from("orders").update({ summary_fingerprint: to }).eq("id", orderId).eq("status", "draft").eq("summary_fingerprint", from).select("id");
  if (error) return failed("marking the size", orderId, error);
  return data.length ? {} : { error: MOVED_ON };
}

// The team has found the size they want, so they can pay like anybody else. This comes before the accounts are sent, so
// that they go out once; when they couldn't be sent, the size is still to be checked.
export const sizeIsThere = (client: SupabaseClient, order: SavedOrder): Promise<Outcome> => mark(client, order.id, order.fingerprint ?? "", (order.fingerprint ?? "").slice(HELD.length));
export const sizeStillOpen = (client: SupabaseClient, order: SavedOrder): Promise<Outcome> => mark(client, order.id, (order.fingerprint ?? "").slice(HELD.length), order.fingerprint ?? "");

// The order with what has arrived for it in the shop's account, all together. The courier collects the rest.
export function withReceipt<Order extends SavedOrder>(order: Order, received: number, now: Date): Order {
  const news = received !== (receivedPkr(order) ?? 0) || claimedPaid(unchecked(order));
  return { ...order, cod: received < orderTotal(order), internalNote: news ? withNote(order, receivedLine(received, now)) : order.internalNote };
}

// The team has looked at its account, and takes the order: paid, or with the rest to pay to the courier. For one that it
// has taken already only the money changes.
export async function accept(client: SupabaseClient, order: SavedOrder, received: number, now: Date): Promise<Outcome> {
  const missing = missingDetails(order.details);
  if (missing.length) return { error: `The ${listed(missing)} ${missing.length > 1 ? "are" : "is"} still missing. Write that under Send to first, or the parcel can't go out.` };
  const { cod, internalNote } = withReceipt(order, received, now);
  const money = { payment_method: cod ? "cod" : "bank_transfer", internal_note: internalNote };
  const confirmed = { status: "confirmed", confirmed_at: now.toISOString() };
  if (order.status === "draft") {
    // Two steps, as the history calls whatever takes an order out of the chat "placed".
    const placed = await move(client, order.id, ["draft"], { status: "placed", placed_at: now.toISOString(), ...money }, order.updatedAt);
    return placed.error ? placed : move(client, order.id, ["placed"], confirmed);
  }
  if (order.status === "placed") return move(client, order.id, ["placed"], { ...confirmed, ...money }, order.updatedAt);
  return move(client, order.id, ["confirmed", "packed", "shipped"], money, order.updatedAt);
}

// The parcel is with the courier. From now on its pieces aren't set aside for it any more (holds.ts), so they leave the
// count itself. With the next report of the till its own count stands again: there the sale has to be rung up.
export async function dispatch(client: SupabaseClient, order: SavedOrder, tracking: string, now: Date): Promise<Outcome> {
  const sent = await move(client, order.id, ["confirmed", "packed"], { status: "shipped", shipped_at: now.toISOString(), tracking_number: tracking });
  return sent.error ? sent : count(client, order, "lowered");
}

type Variant = { id: string; product_id: string; size_label: string; normalized_size: string; stock_qty: number };

// Takes an order's pieces off the count, or puts them back. The remark names those it couldn't do that for.
async function count(client: SupabaseClient, order: SavedOrder, how: "lowered" | "raised"): Promise<Outcome> {
  const lines = order.lines.filter(({ productId }) => productId);
  if (!lines.length) return {};
  const { data, error } = await client.from("product_variants").select("id, product_id, size_label, normalized_size, stock_qty").in("product_id", [...new Set(lines.map(({ productId }) => productId))]).returns<Variant[]>();
  if (error) failed("reading the sizes", order.id, error);
  const changes = new Map<string, { quantity: number; names: string[] }>();
  // Of a product that was deleted there is nothing to count. One that is there without this size needs a look.
  const gone: string[] = [];
  const failures: string[] = [];
  for (const line of lines) {
    const name = `${line.name}${line.size ? ` (${line.size})` : ""}`;
    const sizes = sizesOf((data ?? []).filter((row) => row.product_id === line.productId)).map((row) => ({ id: row.id, size: row.size_label, normalizedSize: row.normalized_size }));
    const size = sizeIn(sizes, line);
    if (error) failures.push(name);
    else if (size) changes.set(size.id, { quantity: (changes.get(size.id)?.quantity ?? 0) + line.quantity, names: [...(changes.get(size.id)?.names ?? []), name] });
    else if (sizes.length) gone.push(name);
  }
  await Promise.all(
    [...changes].map(async ([id, { quantity, names }]) => {
      const { error: notSaved } = await client.rpc("adjust_variant_stock", { p_variant_id: id, p_delta: how === "lowered" ? -quantity : quantity });
      if (notSaved) failures.push(...names);
      if (notSaved) failed(`the stock wasn't ${how}`, order.id, notSaved);
    }),
  );
  const remark = [
    ...(failures.length ? [`The stock of ${listed(failures)} couldn't be ${how}: please change it under Inventory.`] : []),
    ...(gone.length ? [`The catalog no longer has the size of ${listed(gone)}, so no stock was ${how} for it: please check it under Inventory.`] : []),
  ].join(" ");
  return remark ? { remark } : {};
}

export const changeTracking = (client: SupabaseClient, orderId: string, tracking: string): Promise<Outcome> => move(client, orderId, ["shipped"], { tracking_number: tracking });

export const deliver = (client: SupabaseClient, orderId: string, now: Date): Promise<Outcome> => move(client, orderId, ["shipped"], { status: "delivered", delivered_at: now.toISOString() });

// A parcel with cash on delivery: what the courier was paid is with the shop now. `payment_method` stays, as that is how it
// was paid.
export const collect = (client: SupabaseClient, order: SavedOrder, now: Date): Promise<Outcome> =>
  courierOwes(order) ? move(client, order.id, ["delivered"], { internal_note: withNote(order, receivedLine(orderTotal(order), now)) }, order.updatedAt) : Promise.resolve({ error: MOVED_ON });

export async function cancel(client: SupabaseClient, order: SavedOrder, reason: string, now: Date): Promise<Outcome> {
  const from = order.status === "delivered" || order.status === "cancelled" ? [] : [order.status];
  const cancelled = await move(client, order.id, from, { status: "cancelled", cancelled_at: now.toISOString(), cancel_reason: reason || null });
  // Only what has been with the courier has left the count.
  return cancelled.error || order.status !== "shipped" ? cancelled : count(client, order, "raised");
}

// Cancelled by mistake, or paid after all. It goes on where it was: one that nobody had paid is open in the chat again.
export const takeUpAgain = (client: SupabaseClient, order: SavedOrder, now: Date): Promise<Outcome> =>
  move(
    client,
    order.id,
    ["cancelled"],
    { status: order.placedAt ? "placed" : "draft", cancelled_at: null, cancel_reason: null, confirmed_at: null, packed_at: null, shipped_at: null, tracking_number: null, internal_note: withNote(order, settledLine(TAKEN_UP_AGAIN, now)) },
    order.updatedAt,
  );

// They have their answer in the chat, so the page no longer asks the team for one.
export const settle = (client: SupabaseClient, order: SavedOrder, now: Date): Promise<Outcome> =>
  move(client, order.id, ["draft", "placed", "confirmed", "packed"], { internal_note: withNote(order, settledLine("Answered what they asked for", now)) }, order.updatedAt);

const IN_TWO_SIZES = "They ordered this piece in more than one size, so this one can't be changed here. Write it in your note for whoever packs the parcel.";

// Another size for a piece, until the parcel is out. That settles what they asked for.
export async function changeSize(client: SupabaseClient, order: SavedOrder, piece: number, to: { size: string; variant: string }, now: Date): Promise<Outcome> {
  const line = order.lines[piece];
  if (!line || !["placed", "confirmed", "packed"].includes(order.status)) return { error: MOVED_ON };
  // The table has one row for a size, and one for all pieces of a product whose sizes aren't recorded (order.ts, toRows).
  // One piece alone can neither leave such a row nor join another.
  const same = (other: OrderLine) => other !== line && other.productId === line.productId;
  if (to.variant !== line.variant && order.lines.some((other) => same(other) && [line.variant, to.variant].includes(other.variant))) return { error: IN_TWO_SIZES };
  const lines = order.lines.map((other) => (other === line ? { ...line, ...to } : other));
  const label = toRows(lines).find(({ productId, variant }) => productId === line.productId && variant === to.variant)?.label ?? to.size;
  const { data, error } = await client
    .from("order_items")
    .update({ size_label: label, normalized_size: to.variant })
    .eq("order_id", order.id)
    .eq("product_id", line.productId)
    .eq("normalized_size", line.variant)
    .select("id");
  if (error) return failed("changing a size", order.id, error);
  if (!data.length) return { error: MOVED_ON };
  try {
    // With whatever the bot noted in the same moment.
    await new SupabaseOrderStore(client).setNote(order.id, withNote(order, settledLine(`${line.name}: size ${to.size} instead of ${line.size}`, now)));
  } catch (unsaved) {
    console.error("A new size isn't in the order's history", { orderId: order.id, error: unsaved });
    return { remark: "Only the order's history doesn't show it." };
  }
  return {};
}

export async function changeDetails(client: SupabaseClient, orderId: string, details: OrderDetails): Promise<Outcome> {
  const { name, phone, address, city, note } = details;
  const { data, error } = await client.from("orders").update({ customer_name: name, phone, address, city, customer_note: note }).eq("id", orderId).select("id");
  if (error) return failed("changing the details", orderId, error);
  return data.length ? {} : { error: FAILED };
}

// The team's own note. What the bot has noted from the chat stands in the same field and stays.
export async function saveTeamNote(client: SupabaseClient, order: Pick<SavedOrder, "id" | "internalNote" | "updatedAt">, text: string): Promise<Outcome> {
  // Unless the bot noted something in the same moment.
  const { data, error } = await client.from("orders").update({ internal_note: withTeamNote(order, text) || null }).eq("id", order.id).eq("updated_at", order.updatedAt).select("id");
  if (error) return failed("saving the note", order.id, error);
  return data.length ? {} : { error: "The order changed in the same moment. Save the note once more." };
}

// The courier and the tracking ID, on one line.
export const MAX_TRACKING = 100;
export const trackingFrom = (text: string): string | null => cleanText(text, MAX_TRACKING);
