import { z } from "zod";
import { ProductFactsSchema } from "../catalog/facts";

const text = (max: number) => z.string().trim().max(max).default("");

const MAX_PUT_AWAY = 300;
const PutAwaySchema = z.object({ key: z.string().min(1).max(200), at: z.iso.datetime() });

const webAddress = z
  .string()
  .trim()
  .max(300)
  .refine((value) => value === "" || /^https:\/\/[^\s]+$/.test(value), "Use a full https:// address.")
  .default("");

// Digits with country code (923001234567), the way WhatsApp addresses a number; empty: none.
const whatsappDigits = z
  .string()
  .trim()
  .refine((value) => value === "" || /^[1-9]\d{9,14}$/.test(value), "Use digits with the country code, like 923001234567.")
  .default("");

// The catalog website. Customers browse it and ask about a product on WhatsApp, where the bot answers.
export const StorefrontSettingsSchema = z.object({
  announcement: text(160),
  heroTitle: text(80),
  heroText: text(240),
  // The bot's number, which the WhatsApp buttons open; empty hides them.
  whatsappNumber: whatsappDigits,
  email: text(200),
  instagramUrl: webAddress,
  facebookUrl: webAddress,
  tiktokUrl: webAddress,
  sizeGuide: text(2000),
});
export type StorefrontSettings = z.infer<typeof StorefrontSettingsSchema>;

// Everything the bot may say about the shop itself. Owner-edited in /admin/shop; empty means "unknown",
// and the bot then promises that a team member will confirm instead of guessing.
export const ShopSettingsSchema = z.object({
  shopName: text(80),
  botName: text(40),
  about: text(800),
  address: text(400),
  // Karachi time, 24h clock. openHour === closeHour means open all day.
  openHour: z.number().int().min(0).max(23).default(11),
  closeHour: z.number().int().min(0).max(24).default(22),
  closedDays: z.array(z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"])).max(7).default([]),
  delivery: text(1200),
  payment: text(800),
  returns: text(800),
  otherFaq: text(3000),
  toneNotes: text(1200),
  // Pasted real chats between the owner and customers; the strongest signal for sounding like the shop.
  exampleChats: text(12_000),
  // Flat delivery charge (0 = free), shown on the website and quoted by the bot; null = not set.
  deliveryFeePkr: z.number().int().min(0).max(100_000).nullable().default(null),
  // Orders with items worth at least this much ship free, shown on the website and quoted by the bot; null = no
  // free-delivery threshold.
  freeDeliveryFromPkr: z.number().int().min(0).max(10_000_000).nullable().default(null),
  // The bot takes orders in the chat itself (orders/desk.ts): it asks for the name, address and phone number, sends the
  // total with the accounts below, and gives the team the payment screenshot. Off: the team finishes every order by hand.
  takesOrders: z.boolean().default(false),
  // Where customers pay, sent to them exactly as written here. Never shown on the website, nor given to the AI.
  paymentAccounts: text(1000),
  // A piece whose sizes aren't recorded: the team looks for the size before the customer is told where to pay.
  checkSizeFirst: z.boolean().default(false),
  // The bot offers cash on delivery beside the transfer: all of it is paid to the courier, nothing in advance. Off: who
  // asks for it is told that the team decides.
  cashOnDelivery: z.boolean().default(false),
  // Orders that cost more than this, delivery included, have to be paid by transfer; null = no limit.
  codUpToPkr: z.number().int().min(1).max(10_000_000).nullable().default(null),
  // The team's own WhatsApp (edited in /admin/whatsapp). The bot's alerts go there, and it answers nobody who writes from
  // it. Empty: the server's SUPPORT_WA_ID. Never shown on the website, nor given to the AI.
  adminNumber: whatsappDigits,
  // What the shop knows about its pieces and the till doesn't record (edited in /admin/facts).
  productFacts: ProductFactsSchema,
  // Questions of /admin/questions that somebody put away, the newest last: they are listed again when a customer asks
  // after that. One that can't be read is dropped, not the whole file.
  questionsPutAway: z.array(z.unknown()).default([]).catch([]).transform((list) => list.flatMap((one) => PutAwaySchema.safeParse(one).data ?? []).slice(-MAX_PUT_AWAY)),
  // The catalog website (edited in /admin/storefront). The policies above (delivery, payment, returns) show there too.
  storefront: StorefrontSettingsSchema.default(() => StorefrontSettingsSchema.parse({})),
});
export type ShopSettings = z.infer<typeof ShopSettingsSchema>;

// Only with accounts to send: the switch alone changes nothing.
export const botTakesOrders = (shop: Pick<ShopSettings, "takesOrders" | "paymentAccounts">): boolean => shop.takesOrders && shop.paymentAccounts !== "";

// The offer comes with the total, so only where the bot takes the orders.
type CashTerms = Pick<ShopSettings, "takesOrders" | "paymentAccounts" | "cashOnDelivery" | "codUpToPkr">;
export const offersCash = (shop: CashTerms): boolean => botTakesOrders(shop) && shop.cashOnDelivery;
export const offersCashFor = (totalPkr: number, shop: CashTerms): boolean => offersCash(shop) && (shop.codUpToPkr === null || totalPkr <= shop.codUpToPkr);
export const namesCash = (text: string): boolean => /\bcash\s+on\s+delivery\b|\bcod\b|کیش\s*آن/iu.test(text);

// The chat that gets the bot's alerts: the number saved in the admin, else the one the server is set up with.
export const adminChat = <Server extends string | undefined>(shop: Pick<ShopSettings, "adminNumber">, server: Server): string | Server =>
  shop.adminNumber ? `${shop.adminNumber}@c.us` : server;

export const DEFAULT_SHOP_SETTINGS: ShopSettings = ShopSettingsSchema.parse({
  shopName: "Huzaifa Collection",
  botName: "",
});

// Files saved by older versions hold keys the schema no longer has (ordersEnabled, cartReminderMinutes and
// ownerFollowUps, from when the bot took orders). Parsing drops unknown keys, so they still load; the next save
// leaves them out.
export function parseShopSettings(value: unknown): ShopSettings {
  const parsed = ShopSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_SHOP_SETTINGS;
}

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

// Pakistan has no daylight saving time: local = UTC + 5.
export function karachiTime(now: Date): { day: (typeof DAY_KEYS)[number]; hour: number; minute: number; label: string } {
  const local = new Date(now.getTime() + 5 * 60 * 60 * 1_000);
  const hour = local.getUTCHours();
  const minute = local.getUTCMinutes();
  const label = `${DAY_KEYS[local.getUTCDay()]} ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return { day: DAY_KEYS[local.getUTCDay()]!, hour, minute, label };
}

// Midnight in Pakistan (UTC+5, no daylight saving), as an instant.
export function karachiDayStart(now: Date): Date {
  const local = new Date(now.getTime() + 5 * 60 * 60 * 1_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 5 * 60 * 60 * 1_000);
}

const hoursADay = (shop: Pick<ShopSettings, "openHour" | "closeHour">): number => (shop.closeHour - shop.openHour + 24) % 24;
// "Closes: 10am", where 10pm was meant. Customers aren't shown such hours.
export const oddHours = (shop: Pick<ShopSettings, "openHour" | "closeHour">): boolean => hoursADay(shop) > 16;

// What the owner should look at again, said when they save. None of it stops the bot.
export function settingsHints(shop: ShopSettings): string[] {
  const hints: string[] = [];
  if (oddHours(shop)) hints.push(`The shop counts as open from ${hourLabel(shop.openHour)} to ${hourLabel(shop.closeHour)}, ${hoursADay(shop)} hours a day: check "Closes".`);
  if (!botTakesOrders(shop)) return shop.cashOnDelivery ? [...hints, "The bot offers cash on delivery only once it takes orders: tick that too."] : hints;
  if (shop.deliveryFeePkr === null) hints.push("No delivery charge is set: buyers read that your team will tell them.");
  if (!shop.cashOnDelivery && namesCash(shop.payment)) hints.push('Your "Payment" text mentions cash on delivery, but the bot asks buyers to pay first: tick "Cash on delivery", or change the text.');
  if (shop.cashOnDelivery && !namesCash(shop.payment)) hints.push('Your "Payment" text doesn\'t mention cash on delivery, so nobody reads of it on the website.');
  return hints;
}

export type ShopStatus = { open: boolean; nowLabel: string; hoursLabel: string; nextOpenLabel: string | null };

function hourLabel(hour: number): string {
  const normalized = hour % 24;
  const suffix = normalized < 12 ? "am" : "pm";
  const twelve = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${twelve}${suffix}`;
}

export function shopStatus(settings: ShopSettings, now: Date): ShopStatus {
  const { day, hour, label } = karachiTime(now);
  const allDay = settings.openHour === settings.closeHour % 24;
  const withinHours = allDay
    ? true
    : settings.openHour < settings.closeHour
      ? hour >= settings.openHour && hour < settings.closeHour
      : hour >= settings.openHour || hour < settings.closeHour;
  const open = withinHours && !settings.closedDays.includes(day);
  const hoursLabel = allDay ? "24 hours" : `${hourLabel(settings.openHour)} to ${hourLabel(settings.closeHour)}`;
  let nextOpenLabel: string | null = null;
  if (!open) {
    const before = !allDay && hour < settings.openHour && !settings.closedDays.includes(day);
    nextOpenLabel = before ? `today at ${hourLabel(settings.openHour)}` : `${settings.closedDays.length ? "next working day" : "tomorrow"} at ${hourLabel(settings.openHour)}`;
  }
  return { open, nowLabel: label, hoursLabel, nextOpenLabel };
}
