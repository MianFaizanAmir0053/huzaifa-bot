import type { CatalogItem } from "../catalog/search";
import { hasProof, isPaidWith, withNoted } from "./notes";
import { fromRow, toRows, wasBilled, type OrderLine, type SavedOrder } from "./order";
import type { ChatOrders, Draft, OrderStore } from "./store";

// Orders in memory, for tests: what the database would keep (store.ts), also that a piece's row keeps its size only as
// a label.
export class MemoryOrderStore implements OrderStore {
  orders: SavedOrder[] = [];
  // Those of other customers, which hold pieces of the same shop.
  others: SavedOrder[] = [];
  // The parcels with cash on delivery that came back, by the phone number they had gone to.
  parcelsBack: { number: number; phone: string }[] = [];
  reasons = new Map<string, string>();
  // Set to make the next calls fail, as when the database can't be reached.
  down = false;
  // What the team does in the admin while the bot is answering: right before the next call that saves something.
  meanwhile: (() => void) | null = null;

  constructor(
    private readonly catalog: readonly CatalogItem[],
    private readonly now: () => Date = () => new Date("2026-09-28T16:00:00Z"),
  ) {}

  private check(): void {
    if (this.down) throw new Error("The database is down");
  }

  private saving(): void {
    this.check();
    const { meanwhile } = this;
    this.meanwhile = null;
    meanwhile?.();
  }

  private of(id: string): SavedOrder {
    return this.orders.find((order) => order.id === id)!;
  }

  async load(): Promise<ChatOrders> {
    this.check();
    const newest = structuredClone(this.orders).reverse();
    const open = newest.find(({ status }) => status === "draft") ?? null;
    return { open, earlier: newest.filter((order) => order !== open) };
  }

  async save(_conversationId: string, draft: Draft, openId: string | null): Promise<SavedOrder | null> {
    this.saving();
    let order = this.orders.find(({ status }) => status === "draft");
    if (openId && order?.id !== openId) return null;
    if (!order) {
      const number = 1001 + this.orders.length;
      order = { id: `order-${number}`, number, status: "draft", lines: [], details: draft.details, deliveryFeePkr: null, fingerprint: null, cod: false, internalNote: null, createdAt: this.now().toISOString(), updatedAt: "", placedAt: null, movedAt: null, tracking: null };
      this.orders.push(order);
    }
    const lines = toRows(draft.lines).flatMap((row) => {
      const product = this.catalog.find(({ id }) => id === row.productId);
      const variant = product?.variants.find(({ normalizedSize }) => normalizedSize === row.variant);
      if (!product || !variant) throw new Error("unknown_product_or_size");
      return fromRow({ ...row, label: row.label ?? variant.size }).map((line) => ({ ...line, name: product.name, sku: product.sku, pricePkr: product.pricePkr }));
    });
    Object.assign(order, { lines, details: { ...draft.details }, deliveryFeePkr: draft.deliveryFeePkr, fingerprint: null, cod: draft.cod, updatedAt: this.now().toISOString() });
    return structuredClone(order);
  }

  async tell(orderId: string, fingerprint: string): Promise<void> {
    this.saving();
    const order = this.of(orderId);
    if (order.status === "draft") Object.assign(order, { fingerprint, updatedAt: this.now().toISOString() });
  }

  async place(orderId: string, payment: "bank_transfer" | "cod", note: string): Promise<boolean> {
    this.saving();
    const order = this.of(orderId);
    if (order.status !== "draft") return false;
    Object.assign(order, { status: "placed", placedAt: this.now().toISOString(), cod: payment === "cod", internalNote: withNoted(order, { internalNote: note }) || null, updatedAt: this.now().toISOString() });
    return true;
  }

  async cancel(orderId: string, reason: string): Promise<boolean> {
    this.saving();
    const order = this.of(orderId);
    if (order.status !== "draft") return false;
    Object.assign(order, { status: "cancelled", updatedAt: this.now().toISOString() });
    this.reasons.set(orderId, reason);
    return true;
  }

  private besides(orderId: string): SavedOrder[] {
    this.check();
    return [...this.others, ...this.orders].filter(({ id }) => id !== orderId);
  }

  async paidWith(reference: string, orderId: string): Promise<number[]> {
    return this.besides(orderId).filter((order) => isPaidWith(order, reference)).map(({ number }) => number);
  }

  async aboutToPay(lines: readonly OrderLine[], orderId: string): Promise<number[]> {
    const same = (order: SavedOrder) => order.lines.some((one) => lines.some(({ productId, variant }) => productId === one.productId && variant === one.variant));
    return this.besides(orderId).filter((order) => order.status === "draft" && wasBilled(order) && !hasProof(order) && same(order)).map(({ number }) => number);
  }

  async cameBack(phone: string | null): Promise<number[]> {
    this.check();
    return this.parcelsBack.filter((parcel) => parcel.phone === phone).map(({ number }) => number);
  }

  // What the team does with an order in the admin. One that was still open in the chat is placed with it (steps.ts).
  move(orderId: string, status: SavedOrder["status"], tracking: string | null = null): void {
    const order = this.of(orderId);
    const now = this.now().toISOString();
    Object.assign(order, { status, tracking, placedAt: order.placedAt ?? (status === "cancelled" ? null : now), movedAt: now, updatedAt: now });
  }

  async setNote(orderId: string, note: string): Promise<void> {
    this.saving();
    const order = this.of(orderId);
    Object.assign(order, { internalNote: withNoted(order, { internalNote: note }) || null, updatedAt: this.now().toISOString() });
  }
}
