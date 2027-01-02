import { namesCash, offersCash, botTakesOrders, type ShopSettings } from "../shop/settings";
import { formatRs } from "./types";

// The pages about the shop itself. What they say comes from the shop's settings or from how ordering works here. What the
// owner hasn't written down (returns, a charge) is never filled in: the customer is told to ask.

export const PAGES = [
  { href: "/help", label: "Questions and answers" },
  { href: "/delivery", label: "Delivery and payment" },
  { href: "/returns", label: "Returns and exchange" },
  { href: "/size-guide", label: "Size guide" },
  { href: "/track", label: "Track your order" },
  { href: "/contact", label: "Contact" },
  { href: "/about", label: "About us" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
] as const;

// Without a size guide there is no page for it, and without a WhatsApp number no chat to ask about an order in.
export function pagesOf(shop: ShopSettings): { href: string; label: string }[] {
  return PAGES.filter(({ href }) => (href === "/size-guide" ? shop.storefront.sizeGuide : href === "/track" ? shop.storefront.whatsappNumber : true));
}

// What the privacy page and the terms say was last changed on this day.
export const LEGAL_DATE = "2 January 2027";

// For a <script> in the page.
export const safeJson = (value: unknown): string => JSON.stringify(value).replace(/</g, "\\u003c");

export function deliveryFee(shop: Pick<ShopSettings, "deliveryFeePkr" | "freeDeliveryFromPkr">): string {
  if (shop.deliveryFeePkr === null) return "";
  if (shop.deliveryFeePkr === 0) return "Delivery is free.";
  return `Delivery is ${formatRs(shop.deliveryFeePkr)}${shop.freeDeliveryFromPkr !== null ? `, and free from ${formatRs(shop.freeDeliveryFromPkr)}` : ""}.`;
}

export const mapHref = (address: string): string => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.replace(/\s+/g, " "))}`;

// How an order goes, as the bot takes it (orders/desk.ts).
export function orderSteps(shop: ShopSettings): string[] {
  return [
    "Open a piece, pick your size and tap the order button. WhatsApp opens with the message written for you: just send it.",
    ...(botTakesOrders(shop)
      ? [
          "We ask for your name, address and phone number in the chat.",
          `You get the total and where to pay. Then send the payment screenshot in the same chat.${offersCash(shop) ? " For cash on delivery, tell us so and pay the courier instead." : ""}`,
          "Our team checks it, sends your parcel and writes you the tracking ID in the chat.",
        ]
      : ["Our team answers in the chat and finishes the order with you there."]),
  ];
}

export type Question = { ask: string; answer: string; link?: { href: string; label: string } };

export function questionsOf(shop: ShopSettings): Question[] {
  const { sizeGuide, whatsappNumber } = shop.storefront;
  return [
    { ask: "How do I order?", answer: orderSteps(shop).join(" "), link: { href: "/delivery#order", label: "Step by step" } },
    {
      ask: "I don't know my size. What now?",
      answer: "Measure around your chest and type it in on the piece's page, or pick \"not sure\". We help you choose in the chat.",
      ...(sizeGuide ? { link: { href: "/size-guide", label: "Size guide" } } : {}),
    },
    ...(shop.payment ? [{ ask: "How can I pay?", answer: shop.payment, link: { href: "/delivery#payment", label: "Delivery and payment" } }] : []),
    ...(offersCash(shop) && !namesCash(shop.payment) ? [{ ask: "Can I pay cash on delivery?", answer: `Yes${shop.codUpToPkr !== null ? `, for orders up to ${formatRs(shop.codUpToPkr)}` : ""}. You pay the courier the full amount when the parcel arrives.` }] : []),
    { ask: "Is what I see really in stock?", answer: "Prices and stock come from the till in our shop. Where a size hasn't been noted down yet, the page says so and we check it for you before you order." },
    { ask: "Why do some pieces have a drawing and no photo?", answer: "We haven't photographed them yet. The drawing shows what kind of piece it is, not exactly how it looks. Ask about it on WhatsApp." },
    { ask: "I saw something in a video. Do you have it?", answer: "Send us a screenshot on WhatsApp. We look for the same piece, or the closest one we have." },
    ...(whatsappNumber ? [{ ask: "Where is my order?", answer: "Ask in the chat you ordered in. Once your parcel is on its way, you get the tracking ID there.", link: { href: "/track", label: "Track your order" } }] : []),
    { ask: "Can I change or cancel my order?", answer: "Write it in the same chat, with your order number, as early as you can. Our team takes it from there." },
    { ask: "Which languages can I write in?", answer: "English, Urdu or Roman Urdu. Voice notes work too." },
  ];
}
