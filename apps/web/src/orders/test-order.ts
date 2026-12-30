import type { AdminOrder } from "./admin-order";
import type { SavedLine } from "./order";

// Made-up orders for the tests of the admin's side.

export const HOODIE: SavedLine = { productId: "11111111-1111-4111-8111-111111111111", size: "L", variant: "L", quantity: 1, name: "BDG Hoodie", sku: "BDG-01", pricePkr: 2_500 };
export const CAP: SavedLine = { productId: "66666666-6666-4666-8666-666666666666", size: null, variant: "FREE", quantity: 2, name: "NY Cap", sku: "CAP-01", pricePkr: 800 };
export const at = (time: string): string => `2026-09-28T${time}:00.000Z`;

export const adminOrder = (more: Partial<AdminOrder> = {}): AdminOrder => ({
  id: "00000000-0000-4000-8000-000000001001",
  number: 1001,
  status: "placed",
  lines: [HOODIE],
  details: { name: "Ayesha Khan", phone: "920000000001", address: "House 5, Street 2, Gulberg", city: "Lahore", note: null },
  deliveryFeePkr: 250,
  fingerprint: "abc",
  cod: false,
  internalNote: null,
  updatedAt: at("16:00"),
  placedAt: at("16:00"),
  movedAt: null,
  tracking: null,
  createdAt: at("15:50"),
  confirmedAt: null,
  shippedAt: null,
  deliveredAt: null,
  cancelledAt: null,
  cancelReason: null,
  conversationId: "c1",
  chatId: "check-1@c.us",
  whatsapp: "920000000001",
  language: "roman_ur",
  customer: "Ayesha Khan",
  ...more,
});
