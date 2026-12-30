import type { Language } from "@huzaifa/contracts";
import { formatPrice } from "../agent/compose";
import { courierCollects, receivedPkr } from "./notes";
import type { SavedOrder } from "./order";

// What the customer reads once the team has the order: when it moves the order on in the admin, and from the bot when
// they ask where it is. Nothing is promised here that the owner hasn't: no day, and no money back.

type Lines = Record<Language, string>;
export type Told = Pick<SavedOrder, "number" | "status" | "cod" | "tracking" | "lines" | "deliveryFeePkr" | "internalNote">;
export type Update = "confirmed" | "shipped" | "delivered" | "cancelled";
// "billed": the team has found their size, so they were sent the accounts (texts.ts, sizeFound). "changed": a piece comes
// in another size now.
export type Notice = Update | "billed" | "changed";

// What has arrived in the shop's account of an order that the courier collects the rest of, as it is written. Empty when
// it is all still to be paid.
export type Amounts = { received: string; rest: string };
function amountsOf(order: Told): Amounts {
  const received = receivedPkr(order);
  return { received: received ? formatPrice(received) : "", rest: formatPrice(courierCollects(order)) };
}

// What the parcel costs at the door.
function toCourier(order: Told, language: Language, { received, rest } = amountsOf(order)): string {
  const later = order.deliveryFeePkr === null;
  return {
    en: `You pay the courier ${received ? "the remaining " : ""}${rest}${later ? " plus the delivery charge" : ""} when it arrives.`,
    roman_ur: `Parcel milne par courier ko ${received ? "baqi " : ""}${rest}${later ? " aur delivery charge" : ""} dene honge.`,
    ur: `پارسل ملنے پر کوریئر کو ${received ? "باقی " : ""}${rest}${later ? " اور ڈیلیوری چارج" : ""} دینے ہوں گے۔`,
  }[language];
}

const SOON: Lines = {
  en: "We'll dispatch it in our next working hours and send you the tracking ID here in this chat.",
  roman_ur: "Agle working hours mein dispatch karke tracking ID isi chat mein bhej denge.",
  ur: "اگلے ورکنگ آورز میں روانہ کر کے ٹریکنگ آئی ڈی اسی چیٹ میں بھیج دیں گے۔",
};

// Their payment is in the shop's account, all of it or a part, or the team agreed to cash on delivery.
export function nextComesTheParcel(order: Told, language: Language, amounts = amountsOf(order)): string {
  const { number, cod } = order;
  const { received } = amounts;
  const paid: Lines = {
    en: `We've received your payment for order #${number}, thank you! ✅`,
    roman_ur: `Aap ke order #${number} ki payment mil gayi hai, shukriya! ✅`,
    ur: `آپ کے آرڈر #${number} کی ادائیگی مل گئی ہے، شکریہ! ✅`,
  };
  const partly: Lines = {
    en: `We've received ${received} for order #${number}, thank you! ✅`,
    roman_ur: `Aap ke order #${number} ke ${received} mil gaye hain, shukriya! ✅`,
    ur: `آپ کے آرڈر #${number} کے ${received} مل گئے ہیں، شکریہ! ✅`,
  };
  const agreed: Lines = {
    en: `Your order #${number} is confirmed ✅`,
    roman_ur: `Aap ka order #${number} confirm ho gaya hai ✅`,
    ur: `آپ کا آرڈر #${number} کنفرم ہو گیا ہے ✅`,
  };
  const known = cod ? `${(received ? partly : agreed)[language]} ${toCourier(order, language, amounts)}` : paid[language];
  // A payment may also come while the parcel is on its way.
  return order.status === "shipped" ? known : `${known}\n\n${SOON[language]}`;
}

// The team has changed the size of a piece for them.
export const withNewSize = (number: number, name: string, size: string, language: Language): string =>
  ({
    en: `Done: ${name} in your order #${number} now comes in size ${size}.`,
    roman_ur: `Ho gaya: aap ke order #${number} mein ${name} ab size ${size} mein aayega.`,
    ur: `ہو گیا: آپ کے آرڈر #${number} میں ${name} اب سائز ${size} میں آئے گا۔`,
  })[language];

export function onItsWay(order: Told, language: Language): string {
  const { number, cod, tracking } = order;
  const sent: Lines = {
    en: `Your order #${number} is on its way 🚚`,
    roman_ur: `Aap ka order #${number} dispatch ho gaya hai 🚚`,
    ur: `آپ کا آرڈر #${number} روانہ ہو گیا ہے 🚚`,
  };
  const by: Lines = { en: "Courier and tracking ID", roman_ur: "Courier aur tracking ID", ur: "کوریئر اور ٹریکنگ آئی ڈی" };
  return [sent[language], tracking && `${by[language]}: ${tracking}`, cod && toCourier(order, language)].filter(Boolean).join("\n");
}

// `extra`: what the owner wants to tell them with it, in the owner's own words.
export function updateFor(update: Update, order: Told, language: Language, extra = ""): string {
  const { number } = order;
  const said = extra.replace(/\s+/g, " ").trim();
  if (update === "confirmed") return nextComesTheParcel(order, language);
  if (update === "shipped") return onItsWay(order, language);
  if (update === "delivered") {
    return {
      en: `Your order #${number} has been delivered. Thank you for shopping with us! If anything isn't right, just write here.`,
      roman_ur: `Aap ka order #${number} deliver ho gaya hai. Shukriya! Koi masla ho to yahan likh dein.`,
      ur: `آپ کا آرڈر #${number} پہنچ گیا ہے۔ شکریہ! کوئی مسئلہ ہو تو یہاں لکھ دیں۔`,
    }[language];
  }
  const why = said ? `\n${said}` : "";
  return {
    en: `Your order #${number} has been cancelled.${why}\nIf you have a question, just write here.`,
    roman_ur: `Aap ka order #${number} cancel kar diya gaya hai.${why}\nKoi sawal ho to yahan likh dein.`,
    ur: `آپ کا آرڈر #${number} کینسل کر دیا گیا ہے۔${why}\nکوئی سوال ہو تو یہاں لکھ دیں۔`,
  }[language];
}
