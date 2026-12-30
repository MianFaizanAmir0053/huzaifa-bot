import type { StoredMessage } from "../agent/memory";
import { hideAccounts } from "./accounts";
import { withoutAddresses } from "./address";
import { apartFromDetails, holdsDetails, readDetails, splitChest, withoutAddressCodes, withoutMobiles } from "./details";
import type { OrderDetails } from "./order";
import { asksDetails } from "./texts";
import { wholeWords as words } from "./words";

// What they wrote for the parcel is no part of the talk about pieces and sizes.

// Whose parcels went or go where.
type Known = readonly (OrderDetails | null | undefined)[];
const flexible = (text: string): string => text.trim().split(/[\s,،.]+/).filter(Boolean).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(String.raw`[\s,،.]+`);
const written = (known: Known, fields: readonly ("name" | "address")[]): RegExp[] =>
  known.flatMap((details) => fields.map((field) => details?.[field])).flatMap((value) => (value ? [new RegExp(String.raw`(?<![\p{L}\p{N}])${flexible(value)}(?![\p{L}\p{N}])`, "giu")] : []));

// Every message of theirs, read anew. `asked`: did our reply before it ask for their name or address?
function rewritten(messages: readonly StoredMessage[], read: (text: string, asked: boolean) => string): StoredMessage[] {
  let asked = false;
  let ours = false;
  return messages.map((message) => {
    if (message.direction === "outbound") {
      asked = (ours && asked) || asksDetails(message.text ?? "");
      ours = true;
      return message;
    }
    ours = false;
    return message.text ? { ...message, text: read(message.text, asked) } : message;
  });
}

// The chat as it is read for sizes and pieces: "M. Usman" and "Block L" are no sizes, "House 42" is no chest. Their chest
// stays, as we ask for it along with the address.
export function withoutTheirDetails(messages: readonly StoredMessage[], known: Known = []): StoredMessage[] {
  const theirs = written(known, ["name", "address"]);
  return rewritten(messages, (whole, asked) => {
    const text = theirs.reduce((left, pattern) => left.replace(pattern, " "), whole);
    if (!asked) return withoutAddressCodes(text);
    const { chest, text: rest } = splitChest(text, true);
    return [chest !== undefined && `chest ${chest} in`, holdsDetails(rest) ? "" : withoutAddressCodes(rest)].filter(Boolean).join("\n");
  });
}

// What the model reads of it: that the details came, not what they are.
export const DETAILS = "[their name and address for the parcel]";
const ADDRESS = "[address]";
const PHONE = "[phone number]";
const noPhone = (text: string, as?: string): string => withoutMobiles(text, () => true, as);
// One message of theirs. `asked`: did our reply before it ask for their name or address?
export function withoutPrivate(text: string, known: Known = [], asked = false): string {
  const hidden = (said: string) => withoutAddresses(hideAccounts(noPhone(written(known, ["address"]).reduce((left, pattern) => left.replace(pattern, ADDRESS), said), PHONE)), ADDRESS);
  const { chest, text: rest } = asked ? splitChest(text, true) : { text };
  if (!holdsDetails(asked ? rest : noPhone(rest))) return hidden(text);
  const apart = apartFromDetails(rest);
  // "Ali Raza, House 5 Street 2 Lahore. Delivery kab tak?"
  const named = asked || readDetails(rest).sure || (apart !== null && holdsDetails(noPhone(apart.details)));
  return named ? [DETAILS, chest !== undefined && `chest ${chest} in`, apart && hidden(apart.rest)].filter(Boolean).join(", ") : hidden(text);
}
export const withDetailsNamed = (messages: readonly StoredMessage[], known: Known = []): StoredMessage[] => rewritten(messages, (text, asked) => withoutPrivate(text, known, asked));

// "TCS tracking ID 77012345678": the numbers of a parcel the team wrote about, which the bot may repeat.
const PARCEL = words(String.raw`track\w*|parcel|courier|consignment|dispatch\w*|tcs|leopards?|trax|postex|ٹریکنگ|پارسل`);
export const trackingIn = (lines: readonly { role: string; text: string }[]): string[] =>
  lines.flatMap(({ role, text }) => (role === "owner" && PARCEL.test(text) ? (text.match(/\d{3,}/g) ?? []) : []));
