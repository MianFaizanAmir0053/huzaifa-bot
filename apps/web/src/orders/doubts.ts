import { asciiDigits } from "../catalog/codes";
import { repeatedLine } from "./notes";
import type { Proof } from "./proof";

// What speaks against a payment screenshot, for the team: that another order was paid with it, that the money went to
// somebody else, or that it is from another time. A screenshot is easily made up, or sent twice. None of it is said to
// the customer: the reader can be wrong, and only the shop's account knows.

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
const DAY_MS = 24 * 60 * 60_000;
// The day in Pakistan, as "2026-12-28".
const dayOf = (at: number): string => new Date(at + 5 * 60 * 60_000).toISOString().slice(0, 10);

// Words of an account that say nothing about whose it is. Muhammad stands in too many names to tell two people apart.
const ANYBODYS = new Set(
  "account accounts acc bank banks title name number iban branch limited ltd pvt private the and for via with transfer payment paid sent received easypaisa easy paisa jazzcash jazz cash sadapay sada pay nayapay naya raast upaisa zindigi konnect meezan hbl ubl mcb abl bop allied alfalah bankalfalah faysal askari habib metropolitan soneri standard chartered bankislami islami islamic microfinance telenor mobilink wallet mobile shop store collection muhammad mohammad mohammed muhammed mohd".split(" "),
);
const namesIn = (text: string): string[] => (text.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((word) => !ANYBODYS.has(word));
const digitsIn = (text: string): string[] => asciiDigits(text).replace(/(?<=\d)[ -]+(?=\d)/g, "").match(/\d{3,}/g) ?? [];

// Whether the money went to one of the shop's accounts, by a name or the last digits: apps hide the rest ("****4567",
// "HUZ*** A***"). Null when there is nothing to compare.
export function isOurs(paidTo: string, accounts: string): boolean | null {
  const [theirs, ours] = [namesIn(paidTo), namesIn(accounts)];
  const [number, numbers] = [digitsIn(paidTo).at(-1)?.slice(-4), digitsIn(accounts)];
  if (number && numbers.some((one) => one.includes(number))) return true;
  if (theirs.some((name) => ours.some((other) => other.startsWith(name) || name.startsWith(other)))) return true;
  return (theirs.length && ours.length) || (number && numbers.length) ? false : null;
}

// `madeAt`: when the order was opened. `usedFor`: the numbers of other orders with the same transaction ID.
// `proof`: null for one that they only wrote about, with `reference` in it.
export function doubtsAbout(proof: Proof | null, { reference, accounts, madeAt, now, usedFor }: { reference: string | null; accounts: string; madeAt: string; now: Date; usedFor: readonly number[] }): string[] {
  const repeated = reference && usedFor.length ? [repeatedLine(reference, usedFor)] : [];
  if (!proof) return repeated;
  const { paidOn, paidTo } = proof;
  const day = paidOn && DAY.format(new Date(`${paidOn}T00:00:00Z`));
  const made = Date.parse(madeAt);
  return [
    ...repeated,
    ...(reference ? [] : ["No transaction ID can be read on it, so it may have been used before."]),
    ...(paidTo && isOurs(paidTo, accounts) === false ? [`It says the money went to ${paidTo}, which doesn't look like your account.`] : []),
    ...(paidOn && Number.isFinite(made) && paidOn < dayOf(made) ? [`It is from ${day}, before this order was made.`] : []),
    // A day more, for a clock that runs ahead.
    ...(paidOn && paidOn > dayOf(now.getTime() + DAY_MS) ? [`It is dated ${day}, which hasn't come yet.`] : []),
  ];
}
