import type { SupabaseClient } from "@supabase/supabase-js";
import { isUnknownSize, sizeKey } from "../catalog/admin/validation";
import { sizesOf } from "../catalog/last-piece";
import type { CatalogItem } from "../catalog/search";
import { hasProof, onlyRepeats, PROOF_FILTER, proofTimes, settlements, TAKEN_UP_AGAIN } from "./notes";
import { fromRow, type OrderLine, type OrderStatus, type SavedOrder } from "./order";

// Pieces that are as good as sold though the till still counts them: somebody paid for them in the chat, or ordered them
// with cash on delivery, and they haven't left the shop yet. Every report of the till writes stock_qty anew, so they are
// taken off wherever the stock is read, not from the count itself.

// An order that nobody has touched for so long holds nothing any more: most likely it was sent and never marked.
const HELD_FOR_MS = 14 * 24 * 60 * 60_000;

export type HoldingOrder = Pick<SavedOrder, "id" | "number" | "status" | "internalNote" | "placedAt" | "updatedAt"> & {
  lines: readonly OrderLine[];
};
type Hold = { id: string; number: number; quantity: number };
type Wanted = Pick<OrderLine, "size" | "variant">;
// The orders that hold pieces of a product, who came first first.
export type Holds = ReadonlyMap<string, readonly (Hold & Wanted)[]>;

const WITH_THE_TEAM: readonly OrderStatus[] = ["placed", "confirmed", "packed"];
export const isWithTheTeam = ({ status }: Pick<SavedOrder, "status">): boolean => WITH_THE_TEAM.includes(status);
// From the payment proof until the parcel leaves. One that has sent the proof and not the address yet has paid as well.
// Who only shows the payment of another order keeps nobody else from buying, until the team has taken it.
export const holdsPieces = (order: Pick<SavedOrder, "status" | "internalNote">): boolean =>
  ["confirmed", "packed"].includes(order.status) || ((order.status === "placed" || (order.status === "draft" && hasProof(order))) && !onlyRepeats(order));

// The size of a product that a piece of an order is taken from. The shop may have recorded the sizes since somebody
// ordered one that it didn't know: then it is the one they asked for. And the other way round: a size that was noted for
// the last piece goes when new ones arrive, and the piece is one of those whose size nobody knows.
export function sizeIn<Size extends { size: string; normalizedSize: string }>(sizes: readonly Size[], { size, variant }: Wanted): Size | undefined {
  const same = sizes.find(({ normalizedSize }) => normalizedSize.toLowerCase() === variant.toLowerCase());
  if (same) return same;
  if (!isUnknownSize(variant)) return sizes.find(({ normalizedSize }) => isUnknownSize(normalizedSize));
  return size === null ? (sizes.length === 1 ? sizes[0] : undefined) : sizes.find((one) => sizeKey(one.size) === sizeKey(size));
}

// Who paid first comes first, also while their address is still missing. One that was cancelled and taken up again
// comes after those who paid in between.
function since(order: HoldingOrder): number {
  const again = settlements(order).findLast(({ text }) => text === TAKEN_UP_AGAIN)?.at;
  return again ?? Math.min(...proofTimes(order), Date.parse(order.placedAt ?? order.updatedAt));
}

export function holdsOf(orders: readonly HoldingOrder[], now: Date): Holds {
  const holds = new Map<string, (Hold & Wanted)[]>();
  const holding = orders.filter((order) => holdsPieces(order) && now.getTime() - Date.parse(order.updatedAt) < HELD_FOR_MS);
  for (const { id, number, lines } of [...holding].sort((a, b) => since(a) - since(b) || a.number - b.number)) {
    for (const { productId, size, variant, quantity } of lines) {
      if (productId) holds.set(productId, [...(holds.get(productId) ?? []), { id, number, quantity, size, variant }]);
    }
  }
  return holds;
}

type Stocked = Pick<CatalogItem, "variants">;
type Variants = Stocked["variants"];
const pieces = (holds: readonly Hold[]): number => holds.reduce((sum, { quantity }) => sum + quantity, 0);

// A product's sizes with what can still be sold of each.
export function withoutHeld(productId: string, rows: Variants, holds: Holds): Variants {
  const sizes = sizesOf(rows);
  const variants = sizes.length === 1 && rows.length > 1 ? sizes.map((size) => ({ ...size, last: true as const })) : sizes;
  const bySize = new Map<Variants[number], Hold[]>();
  for (const { id, number, quantity, ...wanted } of holds.get(productId) ?? []) {
    const size = sizeIn(variants, wanted);
    if (!size) continue;
    const orders = bySize.get(size) ?? [];
    // One order can have several pieces of it.
    const before = orders.find((order) => order.id === id)?.quantity ?? 0;
    const hold = { id, number, quantity: before + quantity };
    bySize.set(size, before ? orders.map((order) => (order.id === id ? hold : order)) : [...orders, hold]);
  }
  return variants.map((variant) => {
    const orders = bySize.get(variant);
    return orders ? { ...variant, stockQty: Math.max(0, variant.stockQty - pieces(orders)), setAside: { counted: variant.stockQty, orders } } : variant;
  });
}

// How many pieces of each of its sizes are set aside, by size.
export const setAsideOf = (productId: string, variants: Variants, holds: Holds): ReadonlyMap<string, number> =>
  new Map(withoutHeld(productId, variants, holds).map(({ normalizedSize, setAside }) => [normalizedSize, pieces(setAside?.orders ?? [])]));

export const isSetAside = (product: Stocked, orderId: string): boolean => product.variants.some(({ setAside }) => setAside?.orders.some(({ id }) => id === orderId));

// The product as one order sees it: the pieces set aside for it are its own, as far as those who came first left any.
export function forOrder<Product extends Stocked>(product: Product, orderId: string): Product {
  if (!isSetAside(product, orderId)) return product;
  const variants = product.variants.map(({ setAside, ...variant }) => {
    const turn = setAside?.orders.findIndex(({ id }) => id === orderId) ?? -1;
    if (!setAside || turn < 0) return variant;
    const left = Math.max(0, setAside.counted - pieces(setAside.orders.slice(0, turn)));
    return { ...variant, stockQty: variant.stockQty + Math.min(left, setAside.orders[turn]!.quantity) };
  });
  return { ...product, variants };
}

// The numbers of the orders that came first for a piece's size, when there is none left for this one.
export function aheadOf(product: Stocked, line: Wanted, orderId: string): number[] {
  const orders = sizeIn(product.variants, line)?.setAside?.orders ?? [];
  const turn = orders.findIndex(({ id }) => id === orderId);
  return (turn < 0 ? orders : orders.slice(0, turn)).map(({ number }) => number);
}


type Row = {
  id: string;
  order_number: number;
  status: OrderStatus;
  internal_note: string | null;
  placed_at: string | null;
  updated_at: string;
  order_items: { product_id: string | null; size_label: string; normalized_size: string; quantity: number }[];
};

// Nothing is set aside when the orders can't be read: the shop goes on with what the till counts.
export async function loadHolds(client: SupabaseClient, now: Date = new Date()): Promise<Holds> {
  const { data, error } = await client
    .from("orders")
    .select("id, order_number, status, internal_note, placed_at, updated_at, order_items(product_id, size_label, normalized_size, quantity)")
    .or(`status.in.(${WITH_THE_TEAM.join(",")}),and(status.eq.draft,${PROOF_FILTER})`)
    .gte("updated_at", new Date(now.getTime() - HELD_FOR_MS).toISOString())
    .order("updated_at", { ascending: false })
    .limit(1_000)
    .returns<Row[]>();
  if (error) console.error("The pieces set aside for orders couldn't be read", { error: error.message });
  const orders = (data ?? []).map((row): HoldingOrder => ({
    id: row.id,
    number: row.order_number,
    status: row.status,
    internalNote: row.internal_note,
    placedAt: row.placed_at,
    updatedAt: row.updated_at,
    lines: row.order_items.flatMap((item) => fromRow({ productId: item.product_id ?? "", variant: item.normalized_size, quantity: item.quantity, label: item.size_label })),
  }));
  return holdsOf(orders, now);
}
