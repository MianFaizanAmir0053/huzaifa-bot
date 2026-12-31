import { namesCash, offersCash, type ShopSettings } from "../shop/settings";

// Questions about the shop itself: what the owner filled in may be said, and anything left empty is unknown. The bot
// then promises that the team will confirm (and tells the team), never a guess like "yes, exchange is possible".

export const SHOP_TOPICS = ["delivery", "payment", "returns", "address"] as const;
export type ShopTopic = (typeof SHOP_TOPICS)[number];

const PAYMENT = /\b(?:cash\s+on\s+delivery|cod|payments?|jazz\s*cash|easy\s*paisa|bank\s+transfer|online\s+pay\w*|advance)\b|کیش\s*آن|پیمنٹ|ادائیگی/iu;
const DELIVERY = /\b(?:deliver\w*|delivry|dil[ie]very|shipping|courier)\b|\bkab\s+tak\s+(?:mil\w*|aa?y?e?g\w*|po\w?hu?n?ch\w*)\b|\bkitne\s+din\w*\b|\bhow\s+(?:many\s+days|long)\b|\bwhen\s+(?:can|will|do|would)\s+(?:i|we|it)\s+(?:get|receive|arrive|come|reach)\b|ڈیلیوری|ڈلیوری|کتنے\s*دن/iu;
// "Armani Exchange" is a brand, and "wapas dikhao" asks to see something again.
const RETURNS = /(?<!\barmani\s)\bexchange\b|\b(?:returns?|refunds?|wapsi)\b|\bwapas\s+(?:kar|kr|ho|le|de)\w*|\bmoney\s+back\b|\bpais[ae]y?\s+(?:\w+\s+){0,3}wap[ai]s\b|واپس\s*(?:کر|ہو|لے)|واپسی|ایکسچینج|ریٹرن|تبدیل/iu;
const PLACE = String.raw`(?:shop|dukan|dukaan|store|outlet)`;
const WHERE = String.raw`(?:where|kahan|kahaan|kidhar)`;
const ADDRESS = new RegExp(
  String.raw`\b(?:address|location|located)\b|\b${WHERE}\b[^.?!]{0,20}\b${PLACE}\b|\b${PLACE}\b[^.?!]{0,20}\b${WHERE}\b|\bwhere\s+are\s+you\b|\baap\s+(?:log\s+)?(?:kahan|kidhar)\b|ایڈریس|لوکیشن|(?:دکان|شاپ)[^؟۔]{0,15}کہاں`,
  "iu",
);
// The customer giving their own address isn't asking for the shop's.
const OWN_ADDRESS = /\b(?:my|mera|meri|mere)\s+(?:\w+\s+)?(?:address|location)\b|میرا\s*(?:ایڈریس|پتہ)/iu;

export function shopTopicsIn(text: string): ShopTopic[] {
  const topics: ShopTopic[] = [];
  // "Cash on delivery" is about paying.
  if (DELIVERY.test(text.replace(/cash\s+on\s+delivery/giu, " "))) topics.push("delivery");
  if (PAYMENT.test(text)) topics.push("payment");
  if (RETURNS.test(text)) topics.push("returns");
  if (ADDRESS.test(text) && !OWN_ADDRESS.test(text)) topics.push("address");
  return topics;
}

const hasCharge = (shop: ShopSettings) => shop.deliveryFeePkr !== null || shop.freeDeliveryFromPkr !== null;

// What the owner hasn't filled in, in words for the model.
export function unknownShopInfo(shop: ShopSettings): string[] {
  return [
    ...(shop.address ? [] : ["the shop's address or city"]),
    ...(shop.delivery ? [] : ["where it delivers and how long that takes", ...(hasCharge(shop) ? [] : ["the delivery charge, and whether delivery is ever free"])]),
    ...(shop.payment || offersCash(shop) ? [] : ["ways to pay, cash on delivery included"]),
    ...(shop.returns ? [] : ["whether things can be returned or exchanged"]),
  ];
}

// The owner's own delivery text may name the charge already ("Rs 250, free above Rs 5,000"): it isn't said twice.
function namesCharge(delivery: string, charge: string): boolean {
  const numbers = (text: string) => (text.match(/\d[\d,]*/g) ?? []).map((number) => number.replace(/,/g, ""));
  const wanted = numbers(charge);
  return wanted.length > 0 && wanted.every((number) => numbers(delivery).includes(number));
}

export type ShopAnswer = { known: string[]; unknown: ShopTopic[] };

const ASKS_DAYS = /\b(?:kab|din|dino|days?|how\s+long|when)\b|کتنے\s*دن|کب/iu;
const ASKS_CHARGE = /\b(?:charg\w*|chrg\w*|fees?|free|cost\w*|price|rates?|paise|paisay|rs|rupees|how\s+much)\b|\bkitn[aei]\s+(?:k[aei]|h|hai|he|hain|hy|lag\w*)\b|چارج|فری|مفت|پیسے/iu;

// The rules' answer to those questions, in the owner's own words. `charge` is the delivery charge as the prompt words it,
// and `text` what they wrote: the charge alone doesn't answer how many days it takes. `cash`: the shop's terms for cash on
// delivery, where the bot offers it.
export function answerShopTopics(topics: readonly ShopTopic[], shop: ShopSettings, charge: string, text = "", cash = ""): ShopAnswer {
  const answer: ShopAnswer = { known: [], unknown: [] };
  for (const topic of topics) {
    if (topic === "delivery" && !shop.delivery && ASKS_DAYS.test(text)) {
      answer.unknown.push(topic);
      if (!ASKS_CHARGE.test(text)) continue;
    }
    const said = topic === "delivery" ? [shop.delivery, charge && !namesCharge(shop.delivery, charge) && `Delivery charge: ${charge}.`].filter(Boolean).join("\n") : topic === "payment" ? [shop.payment, !namesCash(shop.payment) && cash].filter(Boolean).join("\n") : shop[topic];
    if (said) answer.known.push(said);
    else if (!answer.unknown.includes(topic)) answer.unknown.push(topic);
  }
  return answer;
}
