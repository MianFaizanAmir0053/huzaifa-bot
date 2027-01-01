import type { Language } from "@huzaifa/contracts";
import { formatPrice } from "../agent/compose";
import { romanNextOpen } from "../agent/fallback";
import { formatPhone } from "../lib/phone";
import type { ShopStatus } from "../shop/settings";
import { ACCOUNTS_HEADING, PARCEL } from "./accounts";
import { fullAddress, itemsTotal, needsSizeCheck, orderTotal, wishesIn, type Missing, type SavedLine, type SavedOrder } from "./order";

// What the customer reads while they order in the chat. Written by code: every price, name and account comes from the
// database. None of it may read as a question about their size (agent/fit.ts asksSize): no "?" or "bata dein" in a
// message that names one.

type Lines = Record<Language, string>;

const size = (line: Pick<SavedLine, "size">, language: Language): string => (line.size ? { en: `, size ${line.size}`, roman_ur: `, size ${line.size}`, ur: `، سائز ${line.size}` }[language] : "");
// With what it measures, where the customer checks it and the team picks it.
const fitted = (line: Pick<SavedLine, "size" | "fits">, language: Language): string => `${size(line, language)}${line.size && line.fits ? ` (${line.fits})` : ""}`;
const piece = (line: SavedLine): string => `${line.name} (${line.sku})`;
const price = (line: SavedLine): string => formatPrice(line.pricePkr * line.quantity);

const FIELDS: Record<Missing, Lines> = {
  name: { en: "Your name", roman_ur: "Aap ka naam", ur: "آپ کا نام" },
  phone: { en: "Your mobile number", roman_ur: "Aap ka mobile number", ur: "آپ کا موبائل نمبر" },
  address: { en: "Your full address (house, street, area, city)", roman_ur: "Mukammal address (ghar, gali, area, sheher)", ur: "مکمل پتہ (گھر، گلی، علاقہ، شہر)" },
  city: { en: "Your city", roman_ur: "Aap ka sheher", ur: "آپ کا شہر" },
};
// On top of them, for a piece that goes by the chest. In the words of agent/fit.ts ASKS_CHEST_TOO, so that nobody asks
// for it twice.
const CHEST_TOO: Lines = {
  en: "Your exact chest in inches (recommended, for the right fit)",
  roman_ur: "Apna exact chest inches mein (recommended, sahi fitting ke liye)",
  ur: "اپنا سینہ بھی انچ میں (بہتر فٹنگ کے لیے)",
};
const bullet = (text: string): string => `• ${text}`;
const listed = (missing: readonly Missing[], language: Language, chestToo = false): string =>
  [...missing.filter((field) => field !== "city" || !missing.includes("address")).map((field) => FIELDS[field][language]), ...(chestToo ? [CHEST_TOO[language]] : [])].map(bullet).join("\n");

// They corrected a part of their address that nobody can place, or said only that it has to change.
const WHOLE_ADDRESS: Lines = {
  en: "Please write the full address once more (house, street, area, city), so the parcel reaches the right place.",
  roman_ur: "Poora address ek dafa dobara likh dein (ghar, gali, area, sheher), taake parcel sahi jagah pohanche.",
  ur: "پورا پتہ ایک بار دوبارہ لکھ دیں (گھر، گلی، علاقہ، شہر)، تاکہ پارسل صحیح جگہ پہنچے۔",
};
export const wholeAddress = (language: Language): string => WHOLE_ADDRESS[language];

// Did this message of ours ask for the name or address? What they answer holds no size, whatever the block is called.
const ASKED_FOR = [...Object.values(FIELDS).flatMap((lines) => Object.values(lines).map(bullet)), ...Object.values(WHOLE_ADDRESS)];
export const asksDetails = (text: string): boolean => text.split("\n").some((line) => ASKED_FOR.includes(line));

// Neither a yes nor a no: nobody wrote down whether it comes in the colour they want.
const checksColour = (colour: string, language: Language): string =>
  ({
    en: `Our team checks the colour (${colour}) before sending it.`,
    roman_ur: `Colour (${colour}) team bhejne se pehle check karegi.`,
    ur: `رنگ (${colour}) ٹیم بھیجنے سے پہلے چیک کرے گی۔`,
  })[language];

// The order as it was understood, and what is still needed to send it. `usesChatNumber`: the parcel gets the number they
// write from, unless they give another. `chestToo`: their chest is wanted as well, but the order doesn't wait for it.
// `colour`: one they asked for that isn't recorded. `cash`: they want to pay on delivery. `offered`: the shop lets them
// (settings: cashOnDelivery); otherwise the team decides. `stock`: that they can have it (agent/stock.ts); a size nobody
// recorded is still to be looked for.
type Opening = { usesChatNumber?: boolean; chestToo?: boolean; colour?: string; cash?: boolean; offered?: boolean; stock?: string };
export function orderOpening(lines: readonly SavedLine[], missing: readonly Missing[], language: Language, { usesChatNumber = false, chestToo = false, colour, cash = false, offered = false, stock }: Opening = {}): string {
  const pieces = lines.map((line, index) => `${lines.length > 1 ? `${index + 1}. ` : ""}*${line.name}* (${line.sku})${fitted(line, language)}${line.quantity > 1 ? ` × ${line.quantity}` : ""}: ${price(line)}`);
  return [
    { en: "Sure! Here's your order:", roman_ur: "Ji zaroor! Aap ka order:", ur: "جی ضرور! آپ کا آرڈر:" }[language],
    [...pieces, ...(stock ? [stock] : []), ...sizesToCheck(lines, language), ...(colour ? [checksColour(colour, language)] : [])].join("\n"),
    `${{ en: "To send it, please write here:", roman_ur: "Order bhejne ke liye yahan likh dein:", ur: "آرڈر بھیجنے کے لیے یہاں لکھ دیں:" }[language]}\n${listed(missing, language, chestToo)}`,
    cash && offered
      ? { en: "Then you'll get the total here, and you pay the courier when the parcel arrives.", roman_ur: "Phir total yahin mil jayega, aur paise parcel milne par courier ko dene honge.", ur: "پھر کل رقم یہیں مل جائے گی، اور پیسے پارسل ملنے پر کوریئر کو دینے ہوں گے۔" }[language]
      : cash
      ? { en: "Then our team will tell you here whether cash on delivery works.", roman_ur: "Phir team yahin bata degi ke cash on delivery ho sakti hai ya nahi.", ur: "پھر کیش آن ڈیلیوری کے بارے میں ٹیم یہیں جواب دے گی۔" }[language]
      : offered
      ? { en: "Then you'll get the total here, and you can pay by bank transfer or cash on delivery.", roman_ur: "Phir total yahin mil jayega, aur payment bank transfer ya cash on delivery se ho sakti hai.", ur: "پھر کل رقم یہیں مل جائے گی، اور ادائیگی بینک ٹرانسفر یا کیش آن ڈیلیوری سے ہو سکتی ہے۔" }[language]
      : { en: "Then you'll get the total and our payment account here.", roman_ur: "Phir total aur payment ka account yahin mil jayega.", ur: "پھر کل رقم اور ادائیگی کا اکاؤنٹ یہیں مل جائے گا۔" }[language],
    ...(usesChatNumber
      ? [
          {
            en: "Your phone number will be this WhatsApp number. If you'd like us to use another one, write that too.",
            roman_ur: "Phone number aap ka yehi WhatsApp number likhen ge. Koi aur dena ho to wo bhi likh dein.",
            ur: "فون نمبر آپ کا یہی واٹس ایپ نمبر لکھیں گے۔ کوئی اور دینا ہو تو وہ بھی لکھ دیں۔",
          }[language],
        ]
      : []),
  ].join("\n\n");
}

// Below an answer that may have opened the same way.
export const withoutOpener = (text: string): string => text.replace(/^(?:Sure|Ji zaroor|جی ضرور)! /, "");

// They sent their address before anyone knows what for.
export const detailsKept = (language: Language): string =>
  ({
    en: "Thank you, I have your address 👍 Now tell me which piece you'd like to order.",
    roman_ur: "Shukriya, address mil gaya 👍 Ab bata dein ke kaunsa piece order karna hai.",
    ur: "شکریہ، پتہ مل گیا 👍 اب بتا دیں کہ کون سا پیس آرڈر کرنا ہے۔",
  })[language];

// `reminder`: below the answer to something else.
export function stillMissing(number: number, missing: readonly Missing[], language: Language, reminder = false): string {
  const opening: Lines = reminder
    ? { en: `For your order #${number} I still need:`, roman_ur: `Aap ke order #${number} ke liye bas ye reh gaya hai:`, ur: `آپ کے آرڈر #${number} کے لیے بس یہ رہ گیا ہے:` }
    : { en: "Got it 👍 To send your order I still need:", roman_ur: "Theek hai 👍 Order bhejne ke liye bas ye reh gaya hai:", ur: "ٹھیک ہے 👍 آرڈر بھیجنے کے لیے بس یہ رہ گیا ہے:" };
  return `${opening[language]}\n${listed(missing, language)}`;
}

const LABELS: Record<Language, { delivery: string; free: string; laterCharge: string; plusDelivery: string; total: string; note: string; correct: string }> = {
  en: { delivery: "Delivery", free: "free", laterCharge: "our team will tell you the charge", plusDelivery: "+ delivery", total: "Total", note: "Note", correct: "If anything needs correcting, just write it here." },
  roman_ur: { delivery: "Delivery", free: "free", laterCharge: "charge team bata degi", plusDelivery: "+ delivery", total: "Total", note: "Note", correct: "Kuch theek karna ho to yahan likh dein." },
  ur: { delivery: "ڈیلیوری", free: "مفت", laterCharge: "چارجز ٹیم لکھ دے گی", plusDelivery: "+ ڈیلیوری", total: "کل", note: "نوٹ", correct: "کچھ درست کرنا ہو تو یہاں لکھ دیں۔" },
};

const checksSize = (line: SavedLine, language: Language): string =>
  ({
    en: `Our team checks size ${line.size} of ${line.name} before sending it.`,
    roman_ur: `${line.name} ka size ${line.size} team bhejne se pehle check karegi.`,
    ur: `${line.name} کا سائز ${line.size} ٹیم بھیجنے سے پہلے چیک کرے گی۔`,
  })[language];
const sizesToCheck = (lines: readonly SavedLine[], language: Language): string[] => lines.filter(needsSizeCheck).map((line) => checksSize(line, language));

// Their chest isn't known yet, and the order can go on without it.
export const chestWanted: Lines = {
  en: "Recommended: write your exact chest in inches too, for the right fit.",
  roman_ur: "Recommended: apna exact chest bhi inches mein likh dein, sahi fitting ke liye.",
  ur: "بہتر ہے کہ اپنا سینہ بھی انچ میں لکھ دیں، بہتر فٹنگ کے لیے۔",
};

// By the size chart their chest asks for another size than the one in the order.
export const chestSaysOther = (chest: number, chartSize: string, line: SavedLine, language: Language): string =>
  ({
    en: `By our size chart a ${chest} in chest is size ${chartSize}, and the order has ${line.name} in size ${line.size}. If you'd like to change it, just write it here.`,
    roman_ur: `Size chart ke hisaab se ${chest} in chest ke liye ${chartSize} size hai, aur order mein ${line.name} ka size ${line.size} hai. Badalna ho to yahan likh dein.`,
    ur: `سائز چارٹ کے حساب سے ${chest} انچ سینے کے لیے سائز ${chartSize} ہے، اور آرڈر میں ${line.name} کا سائز ${line.size} ہے۔ بدلنا ہو تو یہاں لکھ دیں۔`,
  })[language];

export const chestNoted = (number: number, chest: number, language: Language): string =>
  ({
    en: `Thank you! I've noted your chest (${chest} in) with order #${number}.`,
    roman_ur: `Shukriya! Aap ka chest (${chest} in) order #${number} ke saath likh liya hai.`,
    ur: `شکریہ! آپ کا سینہ (${chest} انچ) آرڈر #${number} کے ساتھ لکھ لیا ہے۔`,
  })[language];

// `about`: what else to say about the pieces, before the line on corrections. `stock`: that they can have them.
export function orderSummary(order: SavedOrder, language: Language, about: readonly string[] = [], stock?: string): string {
  const labels = { ...PARCEL[language], ...LABELS[language] };
  const { details, deliveryFeePkr: fee } = order;
  const delivery = fee === null ? labels.laterCharge : fee === 0 ? labels.free : formatPrice(fee);
  const { colour } = wishesIn(details.note);
  const checked = [...(stock ? [stock] : []), ...sizesToCheck(order.lines, language), ...(colour ? [checksColour(colour, language)] : [])];
  return [
    [
      `*${labels.title} #${order.number}*`,
      ...order.lines.map((line, index) => `${index + 1}. ${piece(line)}${fitted(line, language)} × ${line.quantity} = ${price(line)}`),
      `${labels.delivery}: ${delivery}`,
      `*${labels.total}: ${formatPrice(orderTotal(order))}${fee === null ? ` ${labels.plusDelivery}` : ""}*`,
    ],
    [
      `${labels.name}: ${details.name ?? ""}`,
      `${labels.phone}: ${details.phone ? formatPhone(details.phone) : ""}`,
      `${labels.address}: ${fullAddress(details)}`,
      ...(details.note ? [`${labels.note}: ${details.note}`] : []),
    ],
    [...checked, ...about, labels.correct],
  ].map((part) => part.join("\n")).join("\n\n");
}

// What happens after the payment, as the owner promised it: in the next working hours, with the tracking ID.
function afterPayment(language: Language, status: ShopStatus): string {
  if (status.open) {
    return {
      en: "Our team will check the payment, dispatch your order and send you the tracking ID here.",
      roman_ur: "Team payment check karke aap ka order dispatch kar degi aur tracking ID isi chat mein bhej degi.",
      ur: "ٹیم ادائیگی چیک کر کے آپ کا آرڈر روانہ کر دے گی اور ٹریکنگ آئی ڈی اسی چیٹ میں بھیج دے گی۔",
    }[language];
  }
  return {
    en: `We're closed right now (${status.hoursLabel}). In our next working hours (${status.nextOpenLabel}) our team will check the payment, dispatch your order and send you the tracking ID here.`,
    roman_ur: `Shop abhi band hai (timing ${status.hoursLabel}). Agle working hours mein (${romanNextOpen(status)} ke baad) team payment check karke aap ka order dispatch kar degi aur tracking ID isi chat mein bhej degi.`,
    ur: `دکان ابھی بند ہے (اوقات ${status.hoursLabel})۔ کھلنے کے بعد ٹیم ادائیگی چیک کر کے آپ کا آرڈر روانہ کر دے گی اور ٹریکنگ آئی ڈی اسی چیٹ میں بھیج دے گی۔`,
  }[language];
}

// Below the accounts, where the shop offers it for this order (read.ts choosesCash knows the word).
const OR_CASH: Lines = {
  en: 'If you\'d rather pay cash on delivery, just write "COD" here.',
  roman_ur: 'Cash on delivery chahiye ho to yahan "COD" likh dein.',
  ur: 'کیش آن ڈیلیوری چاہیے ہو تو یہاں "COD" لکھ دیں۔',
};

// The owner's accounts exactly as they typed them, and what to do with them.
export function whereToPay(order: SavedOrder, accounts: string, language: Language, status: ShopStatus, orCash = false): string {
  const total = `*${formatPrice(orderTotal(order))}*`;
  const later = order.deliveryFeePkr === null;
  const pay: Lines = {
    en: `Please send ${total}, then share the payment screenshot here in this chat.${later ? " Our team will tell you the delivery charge." : ""}`,
    roman_ur: `${total} bhej kar payment ka screenshot isi chat mein bhej dein.${later ? " Delivery ka charge team bata degi." : ""}`,
    ur: `${total} بھیج کر ادائیگی کا اسکرین شاٹ اسی چیٹ میں بھیج دیں۔${later ? " ڈیلیوری کا چارج ٹیم لکھ دے گی۔" : ""}`,
  };
  return [`${ACCOUNTS_HEADING[language]}\n${accounts.trim()}`, pay[language], afterPayment(language, status), ...(orCash ? [OR_CASH[language]] : [])].join("\n\n");
}

// The same once the team has found the size they want (settings: checkSizeFirst).
export function sizeFound(order: SavedOrder, accounts: string, language: Language, status: ShopStatus, orCash = false): string {
  const { number } = order;
  const found: Lines = {
    en: `We have your size for order #${number} ✅`,
    roman_ur: `Order #${number} ka size mil gaya hai ✅`,
    ur: `آرڈر #${number} کا سائز مل گیا ہے ✅`,
  };
  return `${found[language]}\n\n${whereToPay(order, accounts, language, status, orCash)}`;
}

// What showed the payment: a picture, a file such as a PDF, which only the team can open, or its details in words.
export type ProofKind = "screenshot" | "file" | "details";
export const thanksForProof = (language: Language, kind: ProofKind = "screenshot"): string =>
  ({
    en: `Got your payment ${kind}, thank you! 🙏`,
    roman_ur: `Payment ${{ screenshot: "ka screenshot mil gaya", file: "ki file mil gayi", details: "ki details mil gayi hain" }[kind]}, shukriya! 🙏`,
    ur: `ادائیگی ${{ screenshot: "کا اسکرین شاٹ مل گیا", file: "کی فائل مل گئی", details: "کی تفصیل مل گئی" }[kind]}، شکریہ! 🙏`,
  })[language];

export function proofReceived(number: number, language: Language, status: ShopStatus, kind: ProofKind = "screenshot"): string {
  const withTeam: Lines = { en: `Order #${number} is with our team now.`, roman_ur: `Order #${number} ab team ke paas hai.`, ur: `آرڈر #${number} اب ٹیم کے پاس ہے۔` };
  return `${thanksForProof(language, kind)} ${withTeam[language]}\n\n${afterPayment(language, status)}`;
}

// There are no more of it than they ordered, and others may be buying it too: who shows the payment first gets it
// (holds.ts), or who confirms an order with cash on delivery.
export const lastOfIt = (line: SavedLine, language: Language, cash = false): string =>
  ({
    en: `This is the last of *${line.name}*${size(line, language)} we have: it goes to whoever ${cash ? "confirms" : "pays"} first.`,
    roman_ur: `*${line.name}*${size(line, language)} bas itna hi bacha hai: ${cash ? "jo pehle confirm karega" : "jis ki payment pehle aayegi"}, usi ko milega.`,
    ur: `*${line.name}*${size(line, language)} بس اتنا ہی بچا ہے: ${cash ? "جو پہلے کنفرم کرے گا" : "جس کی ادائیگی پہلے آئے گی"}، اسی کو ملے گا۔`,
  })[language];

// A part of the order has sold out since they got the accounts.
export const newTotalFirst = (number: number, language: Language): string =>
  ({
    en: `Please don't pay the old total for order #${number}. Write "ok" here to get the new one.`,
    roman_ur: `Order #${number} ka purana total ab na bhejein. Yahan "ok" likh dein, naya total isi chat mein aa jayega.`,
    ur: `آرڈر #${number} کی پرانی رقم اب نہ بھیجیں۔ یہاں "ok" لکھ دیں، نئی رقم اسی چیٹ میں آ جائے گی۔`,
  })[language];

// The same for one with cash on delivery that they haven't confirmed yet.
export const newTotalNow = (number: number, language: Language): string =>
  ({
    en: `The total of order #${number} has changed. Write "ok" here to get the new one.`,
    roman_ur: `Order #${number} ka total badal gaya hai. Yahan "ok" likh dein, naya total isi chat mein aa jayega.`,
    ur: `آرڈر #${number} کی کل رقم بدل گئی ہے۔ یہاں "ok" لکھ دیں، نئی رقم اسی چیٹ میں آ جائے گی۔`,
  })[language];

// For an order that was cancelled, or is an old one: what becomes of it only the team can say.
export const proofForPast = (number: number, language: Language, kind: ProofKind = "screenshot"): string =>
  `${thanksForProof(language, kind)} ${
    {
      en: `I've passed it on to our team with order #${number}. They'll check it and answer you here in this chat.`,
      roman_ur: `Order #${number} ke saath team ko bhej diya hai. Wo check karke isi chat mein aap ko jawab degi.`,
      ur: `آرڈر #${number} کے ساتھ ٹیم کو بھیج دیا ہے۔ وہ چیک کر کے اسی چیٹ میں آپ کو جواب دے گی۔`,
    }[language]
  }`;

export const anotherProof = (number: number, language: Language): string =>
  ({
    en: `Got this too, thank you! Our team will see it with order #${number}.`,
    roman_ur: `Ye bhi mil gaya, shukriya! Team isay order #${number} ke saath dekh legi.`,
    ur: `یہ بھی مل گیا، شکریہ! ٹیم اسے آرڈر #${number} کے ساتھ دیکھ لے گی۔`,
  })[language];

// They wrote that they paid, and changed the order after that: the accounts with the new total would ask for all of it
// once more.
export const paidBefore = (language: Language): string =>
  ({
    en: "You've written that you've paid, so please don't send the full amount again. Our team will check it and tell you here what is left.",
    roman_ur: "Aap ne likha hai ke payment kar di hai, is liye poori raqam dobara na bhejein. Team check karke baqi raqam isi chat mein likh degi.",
    ur: "آپ نے لکھا ہے کہ ادائیگی کر دی ہے، اس لیے پوری رقم دوبارہ نہ بھیجیں۔ ٹیم چیک کر کے باقی رقم اسی چیٹ میں لکھ دے گی۔",
  })[language];

// All of it has sold out since they got the accounts.
export const dontPay = (number: number, language: Language): string =>
  ({
    en: `Please don't pay for order #${number} now. If you've already paid, write that here and our team will look into it.`,
    roman_ur: `Order #${number} ki payment ab na karein. Agar kar chuke hain to yahan likh dein, team dekh legi.`,
    ur: `آرڈر #${number} کی ادائیگی اب نہ کریں۔ اگر کر چکے ہیں تو یہاں لکھ دیں، ٹیم دیکھ لے گی۔`,
  })[language];

export const proofFailed = (language: Language): string =>
  ({
    en: "This screenshot shows that the payment didn't go through. Please check it in your app, and share the screenshot here once it has.",
    roman_ur: "Is screenshot mein payment fail nazar aa rahi hai. Apni app mein check kar lein, aur payment ho jaye to uska screenshot yahan bhej dein.",
    ur: "اس اسکرین شاٹ میں ادائیگی ناکام نظر آ رہی ہے۔ اپنی ایپ میں چیک کر لیں، اور ادائیگی ہو جائے تو اس کا اسکرین شاٹ یہاں بھیج دیں۔",
  })[language];

export const askForProof = (language: Language): string =>
  ({
    en: "Thank you! Please share the payment screenshot here, so our team can check it.",
    roman_ur: "Shukriya! Payment ka screenshot yahan bhej dein, taake team check kar le.",
    ur: "شکریہ! ادائیگی کا اسکرین شاٹ یہاں بھیج دیں، تاکہ ٹیم چیک کر لے۔",
  })[language];

export const waitingForPayment = (language: Language): string =>
  ({
    en: "Great! Once you've paid, share the screenshot here.",
    roman_ur: "Theek hai! Payment karke screenshot yahan bhej dein.",
    ur: "ٹھیک ہے! ادائیگی کر کے اسکرین شاٹ یہاں بھیج دیں۔",
  })[language];

export const paymentReminder = (number: number, language: Language): string =>
  ({
    en: `For your order #${number}: once you've paid, share the screenshot here.`,
    roman_ur: `Aap ke order #${number} ke liye: payment karke screenshot yahan bhej dein.`,
    ur: `آپ کے آرڈر #${number} کے لیے: ادائیگی کر کے اسکرین شاٹ یہاں بھیج دیں۔`,
  })[language];

// "Mera order kab aayega?", before they paid.
export const sentAfterPayment = (number: number, language: Language): string =>
  ({
    en: `Your order #${number} goes out once you've paid: share the payment screenshot here, then our team will dispatch it and send you the tracking ID in this chat.`,
    roman_ur: `Aap ka order #${number} payment ke baad dispatch hoga: payment karke screenshot yahan bhej dein, phir team order bhej kar tracking ID isi chat mein de degi.`,
    ur: `آپ کا آرڈر #${number} ادائیگی کے بعد ڈسپیچ ہوگا: ادائیگی کر کے اسکرین شاٹ یہاں بھیج دیں، پھر ٹیم آرڈر بھیج کر ٹریکنگ آئی ڈی اسی چیٹ میں دے گی۔`,
  })[language];

// "BDG hoodie L order kar dein", with that very piece ordered already.
export const orderOneMore: Lines = {
  en: 'If you\'d like one more, write "I want to order one more" here.',
  roman_ur: 'Aik aur chahiye ho to yahan "aik aur order kar dein" likh dein.',
  ur: 'ایک اور چاہیے ہو تو یہاں "ایک اور آرڈر کر دیں" لکھ دیں۔',
};

// What they want changed or cancelled about an order the team has already, or that they have paid without a screenshot
// of it: the team decides, and nothing is promised here.
// `sent`: the parcel is on its way already.
export function passedOn(number: number, wants: "cancel" | "change" | "keep" | "refund" | "cancel_refund" | "paid", language: Language, status: ShopStatus, sent = false): string {
  const told: Record<typeof wants, Lines> = {
    keep: {
      en: `Okay, I've told our team that you want to keep order #${number}.`,
      roman_ur: `Theek hai, team ko bata diya hai ke aap order #${number} lena chahte hain.`,
      ur: `ٹھیک ہے، ٹیم کو بتا دیا ہے کہ آپ آرڈر #${number} لینا چاہتے ہیں۔`,
    },
    paid: {
      en: `Okay, I've told our team that you've paid for order #${number}.`,
      roman_ur: `Theek hai, team ko bata diya hai ke aap order #${number} ki payment kar chuke hain.`,
      ur: `ٹھیک ہے، ٹیم کو بتا دیا ہے کہ آپ آرڈر #${number} کی ادائیگی کر چکے ہیں۔`,
    },
    change: sent
      ? {
          en: `Got it. Order #${number} is on its way already, so I've passed this on to our team.`,
          roman_ur: `Theek hai. Order #${number} dispatch ho chuka hai, aap ki ye baat team ko bata di hai.`,
          ur: `ٹھیک ہے۔ آرڈر #${number} روانہ ہو چکا ہے، آپ کی یہ بات ٹیم کو بتا دی ہے۔`,
        }
      : {
          en: `Got it. Order #${number} is already with our team, so I've passed this on to them.`,
          roman_ur: `Theek hai. Order #${number} team ke paas hai, aap ki ye baat team ko bata di hai.`,
          ur: `ٹھیک ہے۔ آرڈر #${number} ٹیم کے پاس ہے، آپ کی یہ بات ٹیم کو بتا دی ہے۔`,
        },
    cancel: {
      en: `Okay, I've told our team that you want to cancel order #${number}.`,
      roman_ur: `Theek hai, team ko bata diya hai ke aap order #${number} cancel karna chahte hain.`,
      ur: `ٹھیک ہے، ٹیم کو بتا دیا ہے کہ آپ آرڈر #${number} کینسل کرنا چاہتے ہیں۔`,
    },
    refund: {
      en: `Okay, I've told our team that you want your money back for order #${number}.`,
      roman_ur: `Theek hai, team ko bata diya hai ke aap order #${number} ke paise wapas chahte hain.`,
      ur: `ٹھیک ہے، ٹیم کو بتا دیا ہے کہ آپ آرڈر #${number} کے پیسے واپس چاہتے ہیں۔`,
    },
    cancel_refund: {
      en: `Okay, I've told our team that you want to cancel order #${number} and get your money back.`,
      roman_ur: `Theek hai, team ko bata diya hai ke aap order #${number} cancel karke paise wapas lena chahte hain.`,
      ur: `ٹھیک ہے، ٹیم کو بتا دیا ہے کہ آپ آرڈر #${number} کینسل کر کے پیسے واپس لینا چاہتے ہیں۔`,
    },
  };
  // Nothing that sounds as if they had the money back already, or as if theirs had arrived.
  if (wants === "refund" || wants === "cancel_refund" || wants === "paid") {
    const checks: Lines = wants === "paid" ? { en: "check it and ", roman_ur: "check karke ", ur: "چیک کر کے " } : { en: "", roman_ur: "", ur: "" };
    const answers: Lines = status.open
      ? { en: `They'll ${checks.en}answer you here in this chat.`, roman_ur: `Wo ${checks.roman_ur}isi chat mein aap ko jawab degi.`, ur: `وہ ${checks.ur}اسی چیٹ میں آپ کو جواب دے گی۔` }
      : {
          en: `The shop is closed right now (${status.hoursLabel}); they'll ${checks.en}answer you here ${status.nextOpenLabel}.`,
          roman_ur: `Shop abhi band hai (timing ${status.hoursLabel}), ${romanNextOpen(status)} ke baad wo ${checks.roman_ur}isi chat mein aap ko jawab degi.`,
          ur: `دکان ابھی بند ہے (اوقات ${status.hoursLabel})، کھلنے کے بعد وہ ${checks.ur}اسی چیٹ میں آپ کو جواب دے گی۔`,
        };
    return `${told[wants][language]} ${answers[language]}`;
  }
  const answer: Lines = status.open
    ? {
        en: "They'll confirm it with you here in this chat.",
        roman_ur: "Wo isi chat mein aap ko confirm kar degi.",
        ur: "وہ اسی چیٹ میں آپ کو کنفرم کر دے گی۔",
      }
    : {
        en: `The shop is closed right now (${status.hoursLabel}); they'll confirm it with you here ${status.nextOpenLabel}.`,
        roman_ur: `Shop abhi band hai (timing ${status.hoursLabel}), ${romanNextOpen(status)} ke baad wo isi chat mein aap ko confirm kar degi.`,
        ur: `دکان ابھی بند ہے (اوقات ${status.hoursLabel})، کھلنے کے بعد وہ اسی چیٹ میں آپ کو کنفرم کر دے گی۔`,
      };
  return `${told[wants][language]} ${answer[language]}`;
}

// "Mera order kab aayega?", once the team has it.
export const withTheTeam = (number: number, language: Language, status: ShopStatus): string =>
  `${{ en: `Order #${number} is with our team.`, roman_ur: `Order #${number} team ke paas hai.`, ur: `آرڈر #${number} ٹیم کے پاس ہے۔` }[language]} ${afterPayment(language, status)}`;

export const orderCancelled = (number: number, language: Language): string =>
  ({
    en: `Okay, your order #${number} is cancelled. If you'd like to see anything else, just write here.`,
    roman_ur: `Theek hai, aap ka order #${number} cancel kar diya hai. Kuch aur dekhna ho to yahan likh dein.`,
    ur: `ٹھیک ہے، آپ کا آرڈر #${number} کینسل کر دیا ہے۔ کچھ اور دیکھنا ہو تو یہاں لکھ دیں۔`,
  })[language];

// They want to pay the courier: only the team can say whether that works for their order. They needn't wait for it to
// pay by transfer (read.ts asksForAccounts knows the word).
const OR_TRANSFER: Lines = {
  en: 'If you\'d rather pay by bank transfer now, just write "account" here.',
  roman_ur: 'Abhi bank transfer karna chahein to yahan "account" likh dein.',
  ur: 'ابھی بینک ٹرانسفر کرنا چاہیں تو یہاں "account" لکھ دیں۔',
};
export const cashOnDelivery = (number: number, language: Language, status: ShopStatus): string => `${cashByTeam(number, language, status)}\n\n${OR_TRANSFER[language]}`;
function cashByTeam(number: number, language: Language, status: ShopStatus): string {
  if (status.open) {
    return {
      en: `For cash on delivery, our team will confirm your order #${number} with you here in this chat.`,
      roman_ur: `Cash on delivery ke liye team aap ka order #${number} isi chat mein aap se confirm kar legi.`,
      ur: `کیش آن ڈیلیوری کے لیے ٹیم آپ کا آرڈر #${number} اسی چیٹ میں آپ سے کنفرم کر لے گی۔`,
    }[language];
  }
  return {
    en: `The shop is closed right now (${status.hoursLabel}). For cash on delivery, our team will confirm your order #${number} with you here ${status.nextOpenLabel}.`,
    roman_ur: `Shop abhi band hai (timing ${status.hoursLabel}). ${romanNextOpen(status)} ke baad team cash on delivery ke liye aap ka order #${number} isi chat mein aap se confirm kar legi.`,
    ur: `دکان ابھی بند ہے (اوقات ${status.hoursLabel})۔ کھلنے کے بعد ٹیم کیش آن ڈیلیوری کے لیے آپ کا آرڈر #${number} اسی چیٹ میں آپ سے کنفرم کر لے گی۔`,
  }[language];
}

// ---- Cash on delivery where the shop offers it (settings: cashOnDelivery). Nothing is paid before the parcel arrives,
// so their word is asked for instead: until then no piece is kept for them.

// All of it, at the door.
function atTheDoor(order: SavedOrder, language: Language): string {
  const total = `*${formatPrice(orderTotal(order))}*`;
  const later = order.deliveryFeePkr === null;
  return {
    en: `You pay the courier ${total}${later ? " plus the delivery charge" : ""} when the parcel arrives, nothing before.`,
    roman_ur: `Parcel milne par courier ko ${total}${later ? " aur delivery charge" : ""} dene honge, pehle kuch nahi dena.`,
    ur: `پارسل ملنے پر کوریئر کو ${total}${later ? " اور ڈیلیوری چارج" : ""} دینے ہوں گے، پہلے کچھ نہیں دینا۔`,
  }[language];
}

// "confirm" is the word that asksForYes knows, and read.ts agreement.
export const confirmToSend = (number: number, language: Language): string =>
  ({
    en: `To confirm order #${number}, please write "confirm" here.`,
    roman_ur: `Order #${number} pakka karne ke liye yahan "confirm" likh dein.`,
    ur: `آرڈر #${number} پکا کرنے کے لیے یہاں "confirm" لکھ دیں۔`,
  })[language];
export const asksForYes = (text: string, number: number): boolean => text.includes(`#${number}`) && text.includes('"confirm"');

export const confirmCash = (order: SavedOrder, language: Language): string =>
  [`${{ en: "Cash on delivery:", roman_ur: "Cash on delivery:", ur: "کیش آن ڈیلیوری:" }[language]} ${atTheDoor(order, language)}`, confirmToSend(order.number, language), OR_TRANSFER[language]].join("\n\n");

// They have confirmed it. The team still looks at it before it goes out, so nothing here says that it is confirmed.
export function orderOnDelivery(order: SavedOrder, language: Language, status: ShopStatus): string {
  const { number } = order;
  const withTeam: Lines = { en: `Order #${number} is with our team ✅`, roman_ur: `Order #${number} team ke paas hai ✅`, ur: `آرڈر #${number} ٹیم کے پاس ہے ✅` };
  const next: Lines = status.open
    ? {
        en: "They'll dispatch it and send you the tracking ID here in this chat.",
        roman_ur: "Wo order dispatch karke tracking ID isi chat mein bhej degi.",
        ur: "وہ آرڈر روانہ کر کے ٹریکنگ آئی ڈی اسی چیٹ میں بھیج دے گی۔",
      }
    : {
        en: `We're closed right now (${status.hoursLabel}). In our next working hours (${status.nextOpenLabel}) they'll dispatch it and send you the tracking ID here.`,
        roman_ur: `Shop abhi band hai (timing ${status.hoursLabel}). Agle working hours mein (${romanNextOpen(status)} ke baad) wo order dispatch karke tracking ID isi chat mein bhej degi.`,
        ur: `دکان ابھی بند ہے (اوقات ${status.hoursLabel})۔ کھلنے کے بعد وہ آرڈر روانہ کر کے ٹریکنگ آئی ڈی اسی چیٹ میں بھیج دے گی۔`,
      };
  return [`${withTeam[language]} ${next[language]}`, atTheDoor(order, language)].join("\n\n");
}

// The order costs more than the owner lets a courier collect.
export const cashOnlyUpTo = (limitPkr: number, language: Language): string =>
  ({
    en: `Cash on delivery is for orders up to ${formatPrice(limitPkr)}. This one costs more, so please pay it by bank transfer.`,
    roman_ur: `Cash on delivery ${formatPrice(limitPkr)} tak ke order par hoti hai. Ye order is se zyada ka hai, is liye payment bank transfer se karni hogi.`,
    ur: `کیش آن ڈیلیوری ${formatPrice(limitPkr)} تک کے آرڈر پر ہوتی ہے۔ یہ آرڈر اس سے زیادہ کا ہے، اس لیے ادائیگی بینک ٹرانسفر سے کرنی ہوگی۔`,
  })[language];

// "COD hai?", without the AI.
export const cashTerms = (limitPkr: number | null, language: Language): string =>
  ({
    en: `Yes, cash on delivery is available${limitPkr === null ? "" : ` for orders up to ${formatPrice(limitPkr)}`}: you pay the courier the full amount when the parcel arrives.`,
    roman_ur: `Ji, cash on delivery ho sakti hai${limitPkr === null ? "" : `, ${formatPrice(limitPkr)} tak ke order par`}: poori raqam parcel milne par courier ko deni hogi.`,
    ur: `جی، کیش آن ڈیلیوری ہو سکتی ہے${limitPkr === null ? "" : `، ${formatPrice(limitPkr)} تک کے آرڈر پر`}: پوری رقم پارسل ملنے پر کوریئر کو دینی ہوگی۔`,
  })[language];

// The owner wants the size looked for before anyone pays (settings: checkSizeFirst).
export function sizeCheckFirst(language: Language, status: ShopStatus): string {
  if (status.open) {
    return {
      en: "Our team will check your size first, then confirm it here and send you the payment account.",
      roman_ur: "Pehle team aap ka size check karegi, phir isi chat mein confirm karke payment ka account bhej degi.",
      ur: "پہلے ٹیم آپ کا سائز چیک کرے گی، پھر اسی چیٹ میں کنفرم کر کے ادائیگی کا اکاؤنٹ بھیج دے گی۔",
    }[language];
  }
  return {
    en: `The shop is closed right now (${status.hoursLabel}). Our team will check your size ${status.nextOpenLabel}, then confirm it here and send you the payment account.`,
    roman_ur: `Shop abhi band hai (timing ${status.hoursLabel}). ${romanNextOpen(status)} ke baad team aap ka size check karegi, phir isi chat mein confirm karke payment ka account bhej degi.`,
    ur: `دکان ابھی بند ہے (اوقات ${status.hoursLabel})۔ کھلنے کے بعد ٹیم آپ کا سائز چیک کرے گی، پھر اسی چیٹ میں کنفرم کر کے ادائیگی کا اکاؤنٹ بھیج دے گی۔`,
  }[language];
}

export const takenOut = (line: SavedLine, language: Language): string =>
  ({
    en: `Sorry, *${line.name}*${size(line, language)} has just sold out, so it's no longer in the order.`,
    roman_ur: `Sorry, *${line.name}*${size(line, language)} abhi khatam ho gaya hai, is liye order mein nahi raha.`,
    ur: `معذرت، *${line.name}*${size(line, language)} ابھی ختم ہو گیا ہے، اس لیے آرڈر میں نہیں رہا۔`,
  })[language];

export const fewerPieces = (line: SavedLine, language: Language): string =>
  ({
    en: `We don't have that many of *${line.name}*${size(line, language)} in stock, so the order has ${line.quantity} for now.`,
    roman_ur: `*${line.name}*${size(line, language)} itne stock mein nahi hain, is liye order mein abhi ${line.quantity} likha hai.`,
    ur: `*${line.name}*${size(line, language)} اتنے اسٹاک میں نہیں ہیں، اس لیے آرڈر میں ابھی ${line.quantity} لکھا ہے۔`,
  })[language];

// There was a number in their message, and nobody could tell what it counts.
export const onePieceSoFar = (line: SavedLine, language: Language): string =>
  ({
    en: `The order has 1 piece of *${line.name}* for now. For more, just write "2 pieces" here.`,
    roman_ur: `Order mein abhi *${line.name}* ka 1 piece likha hai. Zyada chahiye hon to yahan "2 piece" likh dein.`,
    ur: `آرڈر میں ابھی *${line.name}* کا 1 پیس لکھا ہے۔ زیادہ چاہیے ہوں تو یہاں "2 پیس" لکھ دیں۔`,
  })[language];

// A change they asked for that can't be had. This one is a question about their size, and is meant to read like one. With
// the order's number, it is known that the answer is for the order (speaksOfOrder).
export const noSuchSize = (number: number, name: string, asked: string, open: readonly string[], language: Language): string =>
  ({
    en: `Sorry, *${name}* isn't available in size ${asked} right now. For order #${number} you can have it in: ${open.join(", ")}. Which size would you like?`,
    roman_ur: `Sorry, *${name}* abhi ${asked} size mein nahi hai. Order #${number} ke liye ye sizes hain: ${open.join(", ")}. Kaunsa size chahiye?`,
    ur: `معذرت، *${name}* ابھی ${asked} سائز میں نہیں ہے۔ آرڈر #${number} کے لیے یہ سائز ہیں: ${open.join(", ")}۔ کون سا سائز چاہیے؟`,
  })[language];

// "Size change karna hai", and not to which. A question about their size, like the one above.
export const whichSize = (number: number, name: string, open: readonly string[], language: Language): string =>
  ({
    en: `Sure! For order #${number} you can have *${name}* in: ${open.join(", ")}. Which size would you like?`,
    roman_ur: `Theek hai! Order #${number} ke liye *${name}* ke ye sizes hain: ${open.join(", ")}. Kaunsa size chahiye?`,
    ur: `ٹھیک ہے! آرڈر #${number} کے لیے *${name}* کے یہ سائز ہیں: ${open.join(", ")}۔ کون سا سائز چاہیے؟`,
  })[language];

// "Mera order cancel to nahi hua?", "cancel mat karna".
export const notCancelled = (number: number, language: Language): string =>
  ({
    en: `Your order #${number} hasn't been cancelled 👍`,
    roman_ur: `Aap ka order #${number} cancel nahi hua 👍`,
    ur: `آپ کا آرڈر #${number} کینسل نہیں ہوا 👍`,
  })[language];

// "Nahi chahiye", which may have been about something else.
export const howToCancel = (number: number, language: Language): string =>
  ({
    en: `Your order #${number} is still open. To cancel it, just write "cancel" here.`,
    roman_ur: `Aap ka order #${number} abhi khula hai. Cancel karna ho to yahan "cancel" likh dein.`,
    ur: `آپ کا آرڈر #${number} ابھی کھلا ہے۔ کینسل کرنا ہو تو یہاں "cancel" لکھ دیں۔`,
  })[language];

// Is this message of ours about the open order? After one of the last replies was, nobody needs to be reminded of it.
export const speaksOfOrder = (text: string, number: number): boolean => text.includes(`#${number}`) || Object.values(ACCOUNTS_HEADING).some((heading) => text.includes(heading));
// Did this message of ours ask for the payment, or a screenshot of it? "Kar di hai" below it can only be about that.
export const asksForPayment = (text: string): boolean => /screenshot|اسکرین شاٹ/iu.test(text);
// Is it about nothing but the open order? Then "nahi chahiye" below it means the order. Not every one names its number.
const ONLY_ORDER = (["en", "roman_ur", "ur"] as const).flatMap((language) => [askForProof(language), paidBefore(language), proofFailed(language), waitingForPayment(language)]);
const SIZE_FIRST = /send you the payment account\.$|payment ka account bhej degi\.$|ادائیگی کا اکاؤنٹ بھیج دے گی۔$/u;
export const isAboutOrder = (text: string, number: number): boolean => speaksOfOrder(text, number) || asksDetails(text) || ONLY_ORDER.includes(text) || SIZE_FIRST.test(text);

// ---- What the owner gets.

export type Customer = { chatId: string; phoneNumber?: string | null; displayName?: string | null };

// The order with everything needed to send it. `heading` says what happened, `below` what to do about it.
export function orderForOwner(order: SavedOrder, customer: Customer, heading: string, below: readonly string[]): string {
  const { details, deliveryFeePkr: fee } = order;
  const digits = customer.phoneNumber ?? (customer.chatId.endsWith("@c.us") ? customer.chatId.slice(0, -5) : null);
  return [
    heading,
    `Name: ${details.name ?? customer.displayName ?? "unknown"}`,
    digits ? `WhatsApp: +${digits} (https://wa.me/${digits})` : "WhatsApp: number hidden by WhatsApp (reply from the bot phone's chat list)",
    `Phone: ${details.phone ? formatPhone(details.phone) : "not given"}`,
    `Address: ${fullAddress(details) || "not given"}`,
    ...(details.note ? [`Note: ${details.note}`] : []),
    ...order.lines.map((line, index) => `${index + 1}. ${piece(line)}${fitted(line, "en")} × ${line.quantity} = ${price(line)}${needsSizeCheck(line) ? " (size not recorded, please check the shelf)" : ""}`),
    `Pieces ${formatPrice(itemsTotal(order.lines))}, delivery ${fee === null ? "not set" : fee === 0 ? "free" : formatPrice(fee)}, total ${formatPrice(orderTotal(order))}${fee === null ? " + delivery" : ""}`,
    ...below,
  ].join("\n");
}
