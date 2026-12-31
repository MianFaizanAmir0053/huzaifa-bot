import { createHash } from "node:crypto";
import { isUnknownSize, normalizeSize, sizeKey } from "../catalog/admin/validation";
import { hasUnknownSizes, type CatalogItem } from "../catalog/search";
import type { ShopSettings } from "../shop/settings";
import { choiceFor, sizePicker } from "../storefront/sizes";
import { standsIn } from "./cities";

// An order made in the chat: what it holds, what it costs and what is still missing. Prices always come from the
// catalog, never from a message or the model.

export type OrderLine = {
  productId: string;
  // As it was asked for: "L", "32", "5-6 years". Null for a piece that comes in one size.
  size: string | null;
  // The size in the database it is taken from: the one asked for, or "ASKUS" while the shop hasn't recorded its sizes.
  variant: string;
  quantity: number;
};

export type OrderDetails = { name: string | null; phone: string | null; address: string | null; city: string | null; note: string | null };
export const NO_DETAILS: OrderDetails = { name: null, phone: null, address: null, city: null, note: null };

export type OrderStatus = "draft" | "placed" | "confirmed" | "packed" | "shipped" | "delivered" | "cancelled";

// An order as it was saved: names and prices are those the customer was told.
export type SavedLine = OrderLine & {
  name: string;
  sku: string;
  pricePkr: number;
  // What its size measures (fitsOf). Read from the size guide each time, never saved.
  fits?: string;
};
export type SavedOrder = {
  id: string;
  number: number;
  status: OrderStatus;
  lines: SavedLine[];
  details: OrderDetails;
  deliveryFeePkr: number | null;
  // Set once the customer was sent this order's total (orderFingerprint).
  fingerprint: string | null;
  // They want to pay the courier.
  cod: boolean;
  internalNote: string | null;
  createdAt: string;
  updatedAt: string;
  placedAt: string | null;
  // When the team last moved it on: paid, sent, delivered. Null until then.
  movedAt: string | null;
  // The courier and the tracking ID, as the team typed them.
  tracking: string | null;
};

// save_order_draft takes ten rows, and a row up to twenty pieces.
export const MAX_LINES = 10;
export const MAX_QUANTITY = 10;
// The limit of the table's note.
export const MAX_NOTE = 400;

// The team has to look for the size on the shelf.
export const needsSizeCheck = (line: Pick<OrderLine, "size" | "variant">): boolean => line.size !== null && isUnknownSize(line.variant);

const ONE_SIZE = "FREE";

// A piece in the size asked for, as an order can hold it; null when it can't be had in it (or the size is still to be
// asked). More than are in stock are cut down to what there is.
export function lineFor(product: CatalogItem, asked: string | null, quantity = 1, guide = ""): OrderLine | null {
  const wanted = Math.min(Math.max(Math.trunc(quantity) || 1, 1), MAX_QUANTITY);
  const inStock = product.variants.filter((variant) => variant.stockQty > 0);
  const line = (variant: CatalogItem["variants"][number] | undefined, size: string | null): OrderLine | null =>
    variant ? { productId: product.id, size, variant: variant.normalizedSize, quantity: Math.min(wanted, variant.stockQty) } : null;
  const picker = sizePicker(product, guide);
  if (!picker) return line(inStock[0], null);
  if (!asked) return null;
  const unrecorded = inStock.find((variant) => isUnknownSize(variant.normalizedSize));
  const choice = choiceFor(picker, asked);
  if (!choice) return hasUnknownSizes(product) ? line(unrecorded, asked) : null;
  if (choice.state === "gone") return null;
  const recorded = inStock.find((variant) => !isUnknownSize(variant.normalizedSize) && sizeKey(variant.size) === sizeKey(choice.label));
  return line(recorded ?? unrecorded, choice.label);
}

// What a size measures where it decides the fit: "chest 38-40 in" for a shirt, the waist for trousers that come in
// letters. Undefined while the size guide doesn't say.
export function fitsOf(product: CatalogItem, size: string | null, guide: string): string | undefined {
  const picker = size === null ? null : sizePicker(product, guide);
  const choice = picker?.measure ? choiceFor(picker, size!) : undefined;
  const measure = choice?.measures.find(({ name }) => name.toLowerCase() === picker!.measure);
  return measure && measure.inches !== choice!.label ? `${picker!.measure} ${measure.inches} in` : undefined;
}

const sameSize = (a: string | null, b: string | null): boolean => (a === null || b === null ? a === b : sizeKey(a) === sizeKey(b));

// The same pieces, sizes and numbers, in whatever order.
export function sameLines(some: readonly OrderLine[], others: readonly OrderLine[]): boolean {
  const mark = (lines: readonly OrderLine[]) => lines.map(({ productId, size, variant, quantity }) => JSON.stringify([productId, size, variant, quantity])).sort().join();
  return mark(some) === mark(others);
}

// Adds pieces to an order. One already in it is taken as it is asked for now (another size, another number), unless
// it is wanted on top ("aik L bhi").
export function withLines(lines: readonly OrderLine[], added: readonly OrderLine[], onTop = false): OrderLine[] {
  const askedAnew = (line: OrderLine) => added.some((other) => other.productId === line.productId && (!onTop || sameSize(other.size, line.size)));
  return [...lines.filter((line) => !askedAnew(line)), ...added].slice(0, MAX_LINES);
}

export const itemsTotal = (lines: readonly Pick<SavedLine, "pricePkr" | "quantity">[]): number => lines.reduce((sum, line) => sum + line.pricePkr * line.quantity, 0);

// Null while the owner hasn't said what delivery costs.
export function deliveryFeeFor(itemsPkr: number, shop: Pick<ShopSettings, "deliveryFeePkr" | "freeDeliveryFromPkr">): number | null {
  return shop.freeDeliveryFromPkr !== null && itemsPkr >= shop.freeDeliveryFromPkr ? 0 : shop.deliveryFeePkr;
}

export const orderTotal = (order: Pick<SavedOrder, "lines" | "deliveryFeePkr">): number => itemsTotal(order.lines) + (order.deliveryFeePkr ?? 0);

export type Missing = "name" | "phone" | "address" | "city";
export const missingDetails = (details: OrderDetails): Missing[] => (["name", "phone", "address", "city"] as const).filter((field) => !details[field]);

// "House 5, Street 2, Gulberg, Lahore": the city once, however they wrote it.
export function fullAddress({ address, city }: Pick<OrderDetails, "address" | "city">): string {
  if (!address) return city ?? "";
  return !city || standsIn(address, city) ? address : `${address}, ${city}`;
}

export function cleanText(value: string | null | undefined, max: number): string | null {
  const text = (value ?? "").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max).trim() : null;
}

// Their own chest decides how a shirt fits, and a colour the shop hasn't recorded has to be looked for: both go with the
// order, first in its note: "Chest 42 in; Colour: black; shaam ko bhejna".
export type Wishes = { chest?: number; colour?: string; words?: string };
const WISHES = /^(?:Chest (\d{2}(?:\.\d+)?) in(?:; |$))?(?:Colour: ([^;]+)(?:; |$))?/;
export function wishesIn(note: string | null): Wishes {
  const [all = "", chest, colour] = note?.match(WISHES) ?? [];
  return { chest: Number(chest) || undefined, colour, words: note?.slice(all.length) || undefined };
}
// The note with what they told now. The rest of it stays as it was.
export function noteWith(note: string | null, told: Wishes): string | null {
  const before = wishesIn(note);
  const { chest = before.chest, colour = before.colour, words = before.words } = told;
  return cleanText([chest !== undefined && `Chest ${chest} in`, colour && `Colour: ${colour.replace(/;/g, ",")}`, words].filter(Boolean).join("; "), MAX_NOTE);
}

// What the customer was told: the same pieces, prices, address and delivery charge give the same mark.
export function orderFingerprint(lines: readonly SavedLine[], details: OrderDetails, deliveryFeePkr: number | null): string {
  const pieces = lines.map((line) => [line.productId, line.size, line.variant, line.quantity, line.pricePkr]).map((piece) => JSON.stringify(piece)).sort();
  const { name, phone, address, city, note } = details;
  return createHash("sha256").update(JSON.stringify([pieces, name, phone, address, city, note, deliveryFeePkr])).digest("hex").slice(0, 32);
}

// In front of the mark while the team still looks for a size: they have no account to pay to yet.
export const HELD = "size:";
export const isHeld = (order: Pick<SavedOrder, "fingerprint">): boolean => Boolean(order.fingerprint?.startsWith(HELD));
// In front of it when they want to pay the courier: they were sent the total, and asked to confirm the order. It stays
// once they have (notes.ts saidYes).
export const ON_DELIVERY = "cod:";
export const askedToConfirm = (order: Pick<SavedOrder, "fingerprint">): boolean => Boolean(order.fingerprint?.startsWith(ON_DELIVERY));
export const awaitsYes = (order: Pick<SavedOrder, "status" | "fingerprint">): boolean => order.status === "draft" && askedToConfirm(order);
// They were sent the total, however they pay.
export const knowsTotal = (order: Pick<SavedOrder, "fingerprint">): boolean => order.fingerprint !== null && !isHeld(order);
// They were sent the total and the accounts.
export const wasBilled = (order: Pick<SavedOrder, "fingerprint">): boolean => knowsTotal(order) && !askedToConfirm(order);

// ---- Rows of order_items. The table holds one row for a product's size, and pieces whose sizes aren't recorded share
// one: their sizes stand in its label, one for each piece ("M, M, L").

export type OrderRow = { productId: string; variant: string; quantity: number; label: string | null };

export function toRows(lines: readonly OrderLine[]): OrderRow[] {
  const rows = new Map<string, OrderLine[]>();
  for (const line of lines) {
    const key = `${line.productId} ${line.variant}`;
    rows.set(key, [...(rows.get(key) ?? []), line]);
  }
  return [...rows.values()].map((together) => {
    const quantity = together.reduce((sum, line) => sum + line.quantity, 0);
    const sizes = together.map((line) => line.size?.replace(/,/g, " ") ?? null);
    const label = sizes.includes(null) ? null : together.length === 1 ? sizes[0]! : together.flatMap((line, index) => Array<string>(line.quantity).fill(sizes[index]!)).join(", ");
    return { productId: together[0]!.productId, variant: together[0]!.variant, quantity, label };
  });
}

export function fromRow(row: { productId: string; variant: string; quantity: number; label: string }): OrderLine[] {
  const { productId, variant, quantity, label } = row;
  // The catalog's own label for a piece that has no size to pick: "Ask us", "Free size".
  if (isUnknownSize(label) || normalizeSize(label) === ONE_SIZE) return [{ productId, size: null, variant, quantity }];
  const sizes = label.split(", ");
  if (sizes.length !== quantity || sizes.length === 1) return [{ productId, size: label, variant, quantity }];
  return [...new Set(sizes)].map((size) => ({ productId, size, variant, quantity: sizes.filter((other) => other === size).length }));
}
