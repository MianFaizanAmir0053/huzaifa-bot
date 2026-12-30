import type { Language } from "@huzaifa/contracts";
import { asciiDigits } from "../catalog/codes";

// The message with the shop's payment accounts opens with one of these lines (texts.ts). By it, the message is known
// again in the chat's history, and the model is told that it went out, not what stands in it.
export const ACCOUNTS_HEADING: Record<Language, string> = {
  en: "*Payment account:*",
  roman_ur: "*Payment ke liye account:*",
  ur: "*ادائیگی کے لیے اکاؤنٹ:*",
};

// WhatsApp may leave out the stars when a message is quoted, and an apology for a late reply may stand above the line.
const headings = Object.values(ACCOUNTS_HEADING).map((heading) => heading.replace(/\*/g, ""));
export const isAccountsMessage = (text: string): boolean => text.replace(/\*/g, "").split("\n").some((line) => headings.some((heading) => line.trimStart().startsWith(heading)));

// The lines of an order's summary (texts.ts) that say whose parcel it is and where it goes.
export const PARCEL: Record<Language, { title: string; name: string; phone: string; address: string }> = {
  en: { title: "Your order", name: "Name", phone: "Phone", address: "Address" },
  roman_ur: { title: "Aap ka order", name: "Naam", phone: "Phone", address: "Address" },
  ur: { title: "آپ کا آرڈر", name: "نام", phone: "فون", address: "پتہ" },
};
const TITLES = Object.values(PARCEL).map(({ title }) => `${title} #`);
const THEIRS = Object.values(PARCEL).flatMap(({ name, phone, address }) => [name, phone, address].map((label) => `${label}:`));

// What a message of ours says that isn't the model's to know: the shop's accounts, and where a customer lives.
const ACCOUNTS = "[our payment account and the total, with the request to send a screenshot of the payment]";
const DETAILS = "[their name, phone number and address]";
export function hidePrivate(text: string): string {
  if (isAccountsMessage(text)) return ACCOUNTS;
  const lines = text.split("\n");
  if (!lines.some((line) => TITLES.some((title) => line.replace(/\*/g, "").trimStart().startsWith(title)))) return text;
  const theirs = (line: string) => THEIRS.some((label) => line.startsWith(label));
  const first = lines.findIndex(theirs);
  return lines.flatMap((line, index) => (theirs(line) ? (index === first ? [DETAILS] : []) : [line])).join("\n");
}

// An account somebody typed in the chat: "Meezan Bank 0123-0456789-01", "Easypaisa 0300 1234567". The model only hears
// that there was one: a digit it gets wrong would send the money to somebody else. A tracking number stays.
const ACCOUNT = "[account number]";
const words = (list: string) => new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${list})(?![\p{L}\p{N}])`, "iu");
const OF_BANKS = words(
  String.raw`a/?c|acc|accounts?|iban|bank|title|easy\s*paisa|jazz\s*cash|sada\s*pay|naya\s*pay|u\s*paisa|raast|zindigi|konnect|meezan|hbl|ubl|mcb|abl|bop|allied|alfalah|faysal|askari|habib|soneri|standard\s+chartered|bank\s*islami|اکاؤنٹ|بینک|میزان|ایزی\s*پیسہ|جاز\s*کیش`,
);
const OF_MONEY = words(String.raw`pa?yme?nts?|pay|paise|paisa|transfer|پیسے|پیمنٹ`);
const OF_PARCELS = String.raw`track\w*|courier|consignment|cn|tcs|leopards?|m\s?&\s?p|postex|trax|blue\s?ex|call\s?courier|rider|ٹریکنگ|کوریئر`;
const ITS_NUMBER = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${OF_PARCELS})(?![\p{L}\p{N}])[^\n\d]{0,30}$`, "iu");
const ITS_COURIER = new RegExp(String.raw`^[^\n\d]{0,15}(?<![\p{L}\p{N}])(?:${OF_PARCELS})(?![\p{L}\p{N}])`, "iu");
const IBAN = /(?<![\p{L}\p{N}])PK[\s-]?\d{2}(?:[\s-]?[A-Z\d]){20}(?![\p{L}\p{N}])/giu;
const LONG_NUMBER = /(?<![\p{L}\p{N}])\d(?:[ -]{0,2}\d){8,}(?![\p{L}\p{N}])/gu;
export const speaksOfAccount = (text: string): boolean => OF_BANKS.test(text) || (OF_MONEY.test(text) && !words(OF_PARCELS).test(text));
// `near`: the messages around it speak of one.
export function hideAccounts(text: string, near = false): string {
  const plain = asciiDigits(text).replace(IBAN, ACCOUNT);
  if (!near && !speaksOfAccount(plain)) return plain;
  return plain.replace(LONG_NUMBER, (number: string, at: number) => (ITS_NUMBER.test(plain.slice(0, at)) || ITS_COURIER.test(plain.slice(at + number.length)) ? number : ACCOUNT));
}
