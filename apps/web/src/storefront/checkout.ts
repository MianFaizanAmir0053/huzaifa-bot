import { z } from "zod";
import { normalizeSize } from "../catalog/admin/validation";
import { MAX_LINE_QUANTITY, deliveryFeeFor, normalizePhone, type DeliveryPricing } from "../orders/cart";
import type { StoreItem } from "./filter";
import { productHref, type CartLine, type CartQuote, type QuotedLine } from "./types";

// Carts and checkout, without any input or output: the browser only ever says which product, size and quantity.
// Names, prices, stock and delivery are read from the catalog here and again by the database when the order is placed.

export const MAX_CART_LINES = 20;

const CartLineSchema = z.object({
  productId: z.uuid(),
  size: z.string().trim().min(1).max(30),
  quantity: z.number().int().min(1).max(99),
});
export const CartLinesSchema = z.array(CartLineSchema).max(60);

// One line per product and size, in the order they were added, within what one order may hold.
export function mergeLines(lines: readonly CartLine[]): CartLine[] {
  const merged = new Map<string, CartLine>();
  for (const line of lines) {
    const size = normalizeSize(line.size);
    const key = `${line.productId}|${size}`;
    const existing = merged.get(key);
    merged.set(key, { productId: line.productId, size, quantity: Math.min(MAX_LINE_QUANTITY, (existing?.quantity ?? 0) + line.quantity) });
  }
  return [...merged.values()].slice(0, MAX_CART_LINES);
}

export function quoteCart(input: {
  lines: readonly CartLine[];
  items: ReadonlyMap<string, StoreItem>;
  pricing: DeliveryPricing;
  imageUrl: (path: string) => string;
}): CartQuote {
  const lines: QuotedLine[] = [];
  let removed = 0;
  for (const line of mergeLines(input.lines)) {
    const item = input.items.get(line.productId);
    const variant = item?.variants.find((candidate) => normalizeSize(candidate.normalizedSize) === line.size);
    if (!item || !variant) {
      removed += 1;
      continue;
    }
    const maxQuantity = Math.min(MAX_LINE_QUANTITY, variant.stockQty);
    const quantity = Math.min(line.quantity, Math.max(1, maxQuantity));
    lines.push({
      productId: item.id,
      size: line.size,
      quantity,
      name: item.name,
      sku: item.sku,
      href: productHref(item.sku),
      color: item.color,
      image: item.imagePaths[0] ? input.imageUrl(item.imagePaths[0]) : null,
      sizeLabel: variant.size,
      unitPricePkr: item.pricePkr,
      maxQuantity,
      problem: maxQuantity === 0 ? "sold_out" : quantity < line.quantity ? "reduced" : null,
    });
  }
  const itemsTotalPkr = lines.reduce((sum, line) => (line.problem === "sold_out" ? sum : sum + line.unitPricePkr * line.quantity), 0);
  const deliveryFeePkr = itemsTotalPkr > 0 ? deliveryFeeFor(itemsTotalPkr, input.pricing) : 0;
  return {
    lines,
    removed,
    itemsTotalPkr,
    deliveryFeePkr,
    freeDeliveryFromPkr: input.pricing.freeDeliveryFromPkr,
    totalPkr: itemsTotalPkr + (deliveryFeePkr ?? 0),
  };
}

export const PAYMENT_LABELS = { cod: "Cash on delivery", bank_transfer: "Bank transfer" } as const;
export type PaymentMethod = keyof typeof PAYMENT_LABELS;

const oneLine = (min: number, max: number, message: string) =>
  z
    .string()
    .transform((value) => value.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(min, message).max(max, `Use at most ${max} characters.`));

export const CheckoutSchema = z.object({
  name: oneLine(2, 120, "Enter your full name."),
  phone: z
    .string()
    .max(30)
    .transform((value, context) => {
      const phone = normalizePhone(value);
      if (!phone) {
        context.addIssue({ code: "custom", message: "Enter a mobile number like 0300 1234567." });
        return z.NEVER;
      }
      return phone;
    }),
  email: z
    .string()
    .trim()
    .max(320)
    .refine((value) => value === "" || z.email().safeParse(value).success, "That email address doesn't look right.")
    .transform((value) => value.toLowerCase() || null),
  address: oneLine(5, 400, "Enter the house, street and area."),
  city: oneLine(2, 80, "Enter your city."),
  note: z
    .string()
    .transform((value) => value.replace(/\s+/g, " ").trim().slice(0, 400) || null),
  payment: z.enum(["cod", "bank_transfer"], { message: "Choose how you want to pay." }),
});
export type CheckoutDetails = z.output<typeof CheckoutSchema>;
export type CheckoutField = keyof CheckoutDetails;

export type CheckoutParse = { ok: true; details: CheckoutDetails } | { ok: false; errors: Partial<Record<CheckoutField, string>> };

export function parseCheckout(formData: FormData): CheckoutParse {
  const field = (name: string) => String(formData.get(name) ?? "");
  const parsed = CheckoutSchema.safeParse({
    name: field("name"),
    phone: field("phone"),
    email: field("email"),
    address: field("address"),
    city: field("city"),
    note: field("note"),
    payment: field("payment"),
  });
  if (parsed.success) return { ok: true, details: parsed.data };
  const errors: Partial<Record<CheckoutField, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0] as CheckoutField | undefined;
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return { ok: false, errors };
}

export function parseCartJson(value: FormDataEntryValue | null): CartLine[] | null {
  if (typeof value !== "string" || value.length > 10_000) return null;
  try {
    const parsed = CartLinesSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// What went wrong when the database refused an order, in the customer's words.
export function describeOrderError(message: string): { text: string; refreshCart: boolean } {
  if (message.startsWith("out_of_stock")) {
    const items = message.replace(/^out_of_stock:\s*/, "");
    return { text: `Sorry, this just sold out or has fewer left: ${items}. We've updated your bag.`, refreshCart: true };
  }
  if (message.startsWith("price_changed")) return { text: "A price in your bag just changed. Check the new total and order again.", refreshCart: true };
  if (message.startsWith("unknown_product_or_size")) return { text: "Something in your bag is no longer available. We've updated your bag.", refreshCart: true };
  if (message.startsWith("product_not_released")) return { text: "Something in your bag isn't out yet. We've updated your bag.", refreshCart: true };
  if (message.startsWith("too_many_orders")) return { text: "You've placed several orders in the last hour. Message us on WhatsApp and we'll help you with the next one.", refreshCart: false };
  return { text: "We couldn't place your order. Nothing was charged or sent. Please try again.", refreshCart: false };
}
