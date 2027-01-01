import type { Language } from "@huzaifa/contracts";
import { GUIDE, hoodie, item, jeans, plainHoodie } from "../agent/test-chat";
import type { CatalogItem } from "../catalog/search";
import { DEFAULT_SHOP_SETTINGS, type ShopSettings, type ShopStatus } from "../shop/settings";
import { OrderDesk, type DeskContext, type Picture } from "./desk";
import { holdsOf, withoutHeld } from "./holds";
import { lineFor } from "./order";
import type { Proof } from "./proof";
import { MemoryOrderStore } from "./test-store";

// An order desk with orders in memory and a made-up AI, for tests.

export const NOW = new Date("2026-09-28T16:00:00Z");
export const OPEN: ShopStatus = { open: true, nowLabel: "mon 16:00", hoursLabel: "11am to 10pm", nextOpenLabel: null };
export const ACCOUNTS = "Test Bank\nTitle: Made Up Shop\nAccount: 0000-TEST-0000";
export const cap = item("66666666-6666-4666-8666-666666666666", "NY Cap", "cap", ["Free size"]);
export const CATALOG = [hoodie, jeans, plainHoodie, cap];
export const SHOP: ShopSettings = {
  ...DEFAULT_SHOP_SETTINGS, takesOrders: true, paymentAccounts: ACCOUNTS, deliveryFeePkr: 250, storefront: { ...DEFAULT_SHOP_SETTINGS.storefront, sizeGuide: GUIDE },
};
export const DETAILS = "Name: Ali Raza\nAddress: House 5, Street 2, Gulberg, Lahore";

export type Options = Partial<Pick<DeskContext, "replies" | "earlier" | "shownLast" | "quoted" | "chestAsked" | "accountsFailed" | "ownerWrote" | "timeLeft" | "status" | "checkedNow">> & {
  store?: MemoryOrderStore; shop?: Partial<ShopSettings>; now?: Date; language?: Language; catalog?: CatalogItem[]; phoneNumber?: string | null; chatId?: string; answers?: object[];
};
// Every reply goes out, and the desk hears of it, as in the chat.
const answering = (desk: OrderDesk): OrderDesk => {
  const [hear, take] = [desk.hear.bind(desk), desk.take.bind(desk)];
  const gone = async <T,>(reply: Promise<T>): Promise<T> => reply.finally(() => desk.sent());
  return Object.assign(desk, { hear: (...said: Parameters<typeof hear>) => gone(hear(...said)), take: (...lines: Parameters<typeof take>) => gone(take(...lines)) });
};

export const setup = (options: Options = {}) => {
  const catalog = options.catalog ?? CATALOG;
  const store = options.store ?? new MemoryOrderStore(catalog, () => options.now ?? NOW);
  const answers = [...(options.answers ?? [])];
  const asked: string[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    asked.push(String(init.body));
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answers.shift()) }] }, finishReason: "STOP" }] });
  }) as typeof fetch;
  // The pieces of the orders that are paid are set aside, as when the catalog is read from the database.
  const held = () => {
    const holds = holdsOf([...store.others, ...store.orders], options.now ?? NOW);
    return new Map(catalog.map((product) => [product.id, { ...product, variants: withoutHeld(product.id, product.variants, holds) }]));
  };
  const context: Omit<DeskContext, "catalog"> = {
    store, conversationId: "c", shop: { ...SHOP, ...options.shop }, status: options.status ?? OPEN, now: options.now ?? NOW, language: options.language ?? "roman_ur",
    customer: { chatId: options.chatId ?? "923001112223@c.us", phoneNumber: options.phoneNumber },
    replies: options.replies, earlier: options.earlier, shownLast: options.shownLast, quoted: options.quoted, chestAsked: options.chestAsked, accountsFailed: options.accountsFailed,
    ownerWrote: options.ownerWrote, timeLeft: options.timeLeft, checkedNow: options.checkedNow,
    ...(options.answers ? { model: { apiKey: "k".repeat(30), models: ["reader"], fetchImpl } } : {}),
  };
  // `silent`: the reply doesn't go out.
  const silent = async () => (await OrderDesk.at({ ...context, catalog: held() }))!;
  return { store, asked, silent, desk: async () => answering(await silent()) };
};
export const M = lineFor(hoodie, "M", 1, GUIDE)!;
export const picture = async (): Promise<Picture> => ({ base64: "AAAA", mimeType: "image/jpeg" });
export const seen = (proof: Partial<{ is_payment: boolean; amount: number; reference: string; paid_to: string; paid_at: string; paid_on: string; state: Proof["state"] }>) => ({
  is_payment: true, amount: 2_750, reference: "TX123", paid_to: "Made Up Shop", paid_at: "28 Sep 2026, 8:55 PM", paid_on: "2026-09-28", state: "completed", ...proof,
});
export const reading = (json: object) => ({ name: "", phone: "", address: "", city: "", note: "", wants: "none", changes: [], rest: "", ...json });

// An order with its details, waiting for the payment.
export const waiting = async (options: Options = {}) => {
  const all = setup(options);
  await (await setup({ ...options, store: all.store, answers: undefined }).desk()).take([M]);
  await (await setup({ ...options, store: all.store, answers: undefined }).desk()).hear(DETAILS);
  return all;
};
