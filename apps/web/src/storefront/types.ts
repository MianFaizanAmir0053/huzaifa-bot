// What the store shows customers. Exact stock counts never leave the server: a size is in stock, nearly gone or sold out.

export type StoreSize = { size: string; normalized: string; inStock: boolean; low: boolean };

export type StoreProduct = {
  id: string;
  sku: string;
  href: string;
  name: string;
  description: string;
  category: string;
  color: string | null;
  material: string | null;
  tags: string[];
  pricePkr: number;
  // The struck-through price; null unless it's a real discount.
  wasPkr: number | null;
  featured: boolean;
  styleGroup: string | null;
  createdAt: string;
  images: string[];
  sizes: StoreSize[];
  inStock: boolean;
};

export type CartLine = { productId: string; size: string; quantity: number };

// A cart line as it stands now, for display and for checkout.
export type QuotedLine = {
  productId: string;
  size: string;
  quantity: number;
  name: string;
  sku: string;
  href: string;
  color: string | null;
  image: string | null;
  sizeLabel: string;
  unitPricePkr: number;
  // Most the customer can order right now; 0 when sold out.
  maxQuantity: number;
  problem: "sold_out" | "reduced" | null;
};

export type CartQuote = {
  lines: QuotedLine[];
  // Lines that no longer exist in the shop.
  removed: number;
  itemsTotalPkr: number;
  // null: the team confirms the delivery charge.
  deliveryFeePkr: number | null;
  freeDeliveryFromPkr: number | null;
  totalPkr: number;
};

export function productHref(sku: string): string {
  return `/product/${encodeURIComponent(sku.toLowerCase())}`;
}

export function formatRs(amount: number): string {
  return `Rs ${Math.round(amount).toLocaleString("en-PK")}`;
}

export function titleCase(value: string): string {
  return value.replace(/(^|[\s-])(\p{L})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase());
}

export function discountPercent(product: Pick<StoreProduct, "pricePkr" | "wasPkr">): number {
  return product.wasPkr ? Math.round((1 - product.pricePkr / product.wasPkr) * 100) : 0;
}
