import { formatPrice } from "../agent/compose";
import { codeKey } from "../catalog/codes";
import { listed } from "../lib/listed";
import { moment } from "../lib/time-ago";
import { askedToConfirm, orderTotal, type SavedOrder } from "./order";
import { referenceIn } from "./paying";
import type { Proof } from "./proof";
import type { ProofKind } from "./texts";

// An order's internal note: one line for each thing that happened to it in the chat, for the team to read. The desk
// knows by these lines what the customer has sent or asked for already; the table has no other place for it. What the
// team has done about it in the admin stands between them, and its own words below.

// The limit of the table's note.
export const MAX_INTERNAL_NOTE = 2_000;
export const WANTS_CASH = "Wants cash on delivery";
export const CHEST = "Their chest";
const SAYS_PAID = "Says they paid";
// What they want once the team has the order, before their own words.
export const WISHED = { cancel: "Wants to cancel", refund: "Wants their money back", change: "Wants to change", keep: "Wants to keep it", again: "Asks about it again" };
export type WishKind = keyof typeof WISHED;
// Lines that say when: "Payment proof, 2026-12-28 17:05: Rs 500". The last two are the team's: it has looked at its
// account, or has settled what they wanted.
const PROOF = "Payment proof";
const FAILED = "Failed payment screenshot";
const DOUBT = "Check this payment";
const RECEIVED = "Payment received";
const SETTLED = "Settled";
type Stamped = typeof PROOF | typeof FAILED | typeof DOUBT | typeof RECEIVED | typeof SETTLED;
const pattern = (kind: Stamped) => new RegExp(`^${kind}, (\\d{4}-\\d\\d-\\d\\d) (\\d\\d:\\d\\d): (.*)$`);
const PATTERNS: Record<Stamped, RegExp> = { [PROOF]: pattern(PROOF), [FAILED]: pattern(FAILED), [DOUBT]: pattern(DOUBT), [RECEIVED]: pattern(RECEIVED), [SETTLED]: pattern(SETTLED) };

type Noted = Pick<SavedOrder, "internalNote">;
const linesOf = (order: Noted): string[] => (order.internalNote ?? "").split("\n");
const stamp = (kind: Stamped, now: Date, text: string): string => `${kind}, ${new Date(now.getTime() + 5 * 60 * 60_000).toISOString().slice(0, 16).replace("T", " ")}: ${text}`;
const stamped = (order: Noted, kind: Stamped): { at: number; text: string }[] =>
  linesOf(order).flatMap((line) => {
    const [, day, time, text] = line.match(PATTERNS[kind]) ?? [];
    return day ? [{ at: Date.parse(`${day}T${time}:00+05:00`), text: text! }] : [];
  });
// What was noted after the last line of a kind.
const after = (order: Noted, kind: Stamped): Noted => {
  const lines = linesOf(order);
  return { internalNote: lines.slice(lines.findLastIndex((line) => PATTERNS[kind].test(line)) + 1).join("\n") };
};

// ---- Their payment.

// The same as hasProof, for the database.
export const PROOF_FILTER = `internal_note.like."*${PROOF}, 20*"`;
export const hasProof = (order: Noted): boolean => stamped(order, PROOF).length > 0;
export const hasFailed = (order: Noted): boolean => stamped(order, FAILED).length > 0;
// By what they sent or wrote: nobody asks them for the money again, and only the team can cancel it.
export const claimedPaid = (order: Noted): boolean => hasProof(order) || linesOf(order).some((line) => line.startsWith(`${SAYS_PAID}: `));

// What they have sent or written of a payment since the team last looked at its account.
export const unchecked = (order: Noted): Noted => after(order, RECEIVED);
// Each time it did: all that had arrived for the order by then.
export const receipts = (order: Noted): { at: number; amountPkr: number }[] => stamped(order, RECEIVED).map(({ at, text }) => ({ at, amountPkr: Number(text.replace(/\D/g, "")) }));
// Null while it hasn't.
export const receivedPkr = (order: Noted): number | null => receipts(order).at(-1)?.amountPkr ?? null;
// What the parcel costs at the door: what hasn't arrived in the account.
export const courierCollects = (order: Noted & Pick<SavedOrder, "cod" | "lines" | "deliveryFeePkr">): number => (order.cod ? Math.max(0, orderTotal(order) - (receivedPkr(order) ?? 0)) : 0);
// They have confirmed an order with cash on delivery in the chat. Who sent a payment instead never wrote that.
export const saidYes = (order: Noted & Pick<SavedOrder, "cod" | "fingerprint" | "placedAt">): boolean => order.cod && order.placedAt !== null && askedToConfirm(order) && linesOf(order).includes(WANTS_CASH);
// Delivered, and what the courier was paid for it hasn't been written down yet.
export const courierOwes = (order: Parameters<typeof courierCollects>[0] & Pick<SavedOrder, "status">): boolean => order.status === "delivered" && courierCollects(order) > 0;
// They pay the courier, and have sent or written of a payment all the same that the team hasn't looked at yet.
export const paysAfterAll = (order: Noted & Pick<SavedOrder, "cod">): boolean => order.cod && claimedPaid(unchecked(order));

// What is known of the payment, for the team.
export function paidSoFar(order: Noted): string[] {
  const proof = stamped(order, PROOF).at(-1);
  if (proof) return [`They have sent a payment proof for it: ${proof.text}.`];
  return [...(claimedPaid(order) ? ["They say they have paid for it."] : []), ...(hasFailed(order) ? ["Their screenshot showed a failed payment."] : [])];
}

// The payments in their screenshots, without what they wrote with them. The same one sent twice counts once.
const shownIn = (order: Noted): string[] => [...new Set(stamped(order, PROOF).map(({ text }) => text.replace(/ \(".*"\)$/, "")))];
const amountsIn = (payments: readonly string[]): number[] =>
  payments.flatMap((text) => {
    const amount = text.match(/^Rs ([\d,]+)/)?.[1];
    return amount ? [Number(amount.replaceAll(",", ""))] : [];
  });
// What each of them says was sent.
export const proofAmounts = (order: Noted): number[] => amountsIn(shownIn(order));
// Those of the ones that came since the team last looked at its account.
export function newAmounts(order: Noted): number[] {
  const news = unchecked(order);
  const known = shownIn({ internalNote: linesOf(order).slice(0, -linesOf(news).length).join("\n") });
  return amountsIn(shownIn(news).filter((payment) => !known.includes(payment)));
}

// What speaks against the screenshots that came since the team last looked at its account (doubts.ts).
export const doubtsIn = (order: Noted): string[] => [...new Set(stamped(unchecked(order), DOUBT).map(({ text }) => text))];
// "order #1037", "orders #1037 and #1038"
export const ordersNamed = (numbers: readonly number[]): string => `order${numbers.length > 1 ? "s" : ""} ${listed(numbers.map((number) => `#${number}`))}`;
// Parcels that weren't taken at the door: orders with cash on delivery that were cancelled after they had been sent.
export const cameBackLine = (numbers: readonly number[]): string => `${ordersNamed(numbers).replace("o", "O")} with cash on delivery came back from this customer before.`;
const REPEATED = "Its transaction ID";
const REPEATS = new RegExp(`^${REPEATED} (.+) stands on `);
export const repeatedLine = (reference: string, usedFor: readonly number[]): string => `${REPEATED} ${reference} stands on the payment for ${ordersNamed(usedFor)} already.`;
// All they have shown is what another order was paid with, and the team hasn't said yet that it is fine.
export function onlyRepeats(order: Noted): boolean {
  const repeated = new Set(doubtsIn(order).flatMap((doubt) => REPEATS.exec(doubt)?.[1] ?? []).map(codeKey));
  return repeated.size > 0 && receivedPkr(order) === null && !linesOf(order).includes(WANTS_CASH) && shownIn(order).every((text) => repeated.has(codeKey(referenceOf(text) ?? "")));
}
// The transaction ID of a payment they have shown, on a screenshot or in their words.
const referenceOf = (text: string): string | undefined => text.match(/(?:^|, )ref (.+)$/)?.[1];
// However it is written: "TX 123-456" is TX123456.
export const isPaidWith = (order: Noted, reference: string): boolean => shownIn(order).some((text) => codeKey(referenceOf(text) ?? "") === codeKey(reference));

// When their payment screenshots came, to the minute. `failed`: also those of a payment that didn't go through.
export const proofTimes = (order: Noted, { failed = false } = {}): number[] => [...stamped(order, PROOF), ...(failed ? stamped(order, FAILED) : [])].map(({ at }) => at);

// ---- What they want.

// What they asked for since the team last settled something. To ask for it once more takes nothing back.
export function theirWish(order: Noted): { kind: Exclude<WishKind, "again">; words: string } | undefined {
  const kinds = (Object.keys(WISHED) as WishKind[]).filter((kind) => kind !== "again");
  const line = linesOf(after(order, SETTLED)).findLast((some) => kinds.some((kind) => some.startsWith(WISHED[kind])));
  const kind = kinds.find((some) => line?.startsWith(WISHED[some]));
  return kind && { kind, words: line!.slice(WISHED[kind].length).replace(/^: /, "") };
}
export const lastWish = (order: Noted) => theirWish(order)?.kind;
// Whether the team has this in front of it already.
export const isAsked = (order: Noted, line: string): boolean => linesOf(after(order, SETTLED)).some((some) => some.startsWith(line));
export const settlements = (order: Noted): { at: number; text: string }[] => stamped(order, SETTLED);
export const TAKEN_UP_AGAIN = "Taken up again";

// ---- Lines to add.

const theirWords = (text: string): string => text.replace(/\s+/g, " ").trim().slice(0, 200);

export const describeProof = (proof: Proof): string =>
  [
    proof.amountPkr !== null && formatPrice(proof.amountPkr),
    proof.state !== "unclear" && proof.state,
    proof.paidTo && `to ${proof.paidTo}`,
    proof.paidAt,
    proof.reference && `ref ${proof.reference}`,
  ].filter(Boolean).join(", ");

export const wishLine = (kind: WishKind, words: string): string => `${WISHED[kind]}: ${theirWords(words)}`;
export const saysPaidLine = (words: string): string => `${SAYS_PAID}: ${theirWords(words)}`;
export const failedLine = (proof: Proof, now: Date): string => stamp(FAILED, now, describeProof(proof));
export function proofLine(proof: Proof | null, kind: ProofKind, words: string, now: Date): string {
  const quote = words ? ` ("${theirWords(words)}")` : "";
  const what = proof ? describeProof(proof) || "nothing readable" : { screenshot: "a picture nobody has read yet", file: "a file the bot can't open", details: ["in their words", referenceIn(words)].filter(Boolean).join(", ref ") }[kind];
  return stamp(PROOF, now, `${what}${quote}`);
}
export const doubtLine = (doubt: string, now: Date): string => stamp(DOUBT, now, doubt);
export const receivedLine = (amountPkr: number, now: Date): string => stamp(RECEIVED, now, formatPrice(amountPkr));
// `what`: what was done about it.
export const settledLine = (what: string, now: Date): string => stamp(SETTLED, now, what);

// The note with more lines.
export const withNote = (order: Noted, ...added: string[]): string => fitting([...linesOf(order), ...added.filter((line) => line !== WANTS_CASH || !linesOf(order).includes(WANTS_CASH))].filter(Boolean)).join("\n");

// ---- The team writes its own words in the same field. They never take away a line that the desk goes by.

const WORDS = [`${SAYS_PAID}: `, `${CHEST}: `, ...Object.values(WISHED).map((wish) => `${wish}: `)];
const isFromChat = (line: string): boolean => line === WANTS_CASH || WORDS.some((start) => line.startsWith(start)) || [PROOF, FAILED, DOUBT].some((kind) => PATTERNS[kind as Stamped].test(line));
const isNoted = (line: string): boolean => isFromChat(line) || PATTERNS[RECEIVED].test(line) || PATTERNS[SETTLED].test(line);
export const notedLines = (order: Noted): string[] => linesOf(order).filter(isNoted);
// What came from the chat, for people to read: "Payment proof, 28 Dec, 3:11 pm: Rs 4,000".
export const chatLog = (order: Noted, now = new Date()): string[] =>
  linesOf(order)
    .filter(isFromChat)
    .map((line) => line.replace(/^([^:]*), (\d{4}-\d\d-\d\d) (\d\d:\d\d):/, (_all, what: string, day: string, time: string) => `${what}, ${moment(`${day}T${time}:00+05:00`, now)}:`));
export const teamNote = (order: Noted): string => linesOf(order).filter((line) => !isNoted(line)).join("\n").trim();
export const MAX_TEAM_NOTE = 1_000;
export const withTeamNote = (order: Noted, text: string): string => fitting([...notedLines(order), text.trim().slice(0, MAX_TEAM_NOTE)].filter(Boolean)).join("\n");

// The note as it stands in the table now, with the lines that the desk has added to the one it read before. Whatever
// the team did in the meantime stays.
export function withNoted(now: Noted, desk: Noted): string {
  const known = notedLines(now);
  const added = notedLines(desk).filter((line) => {
    const index = known.indexOf(line);
    if (index >= 0) known.splice(index, 1);
    return index < 0;
  });
  return withNote(now, ...added);
}

// When there are too many for the table, the oldest of what they said several times goes first, then the oldest of the
// rest. The last payment stays, and so does what the team wrote.
function fitting(all: readonly string[]): string[] {
  const lines = [...all];
  const shorten = (goes: (line: string) => boolean) => {
    while (lines.join("\n").length > MAX_INTERNAL_NOTE) {
      const [oldest, ...newer] = lines.flatMap((line, index) => (goes(line) ? [index] : []));
      if (oldest === undefined || !newer.length) return;
      lines.splice(oldest, 1);
    }
  };
  const starts = (kind: string) => (line: string) => isNoted(line) && line.startsWith(kind);
  for (const kind of [WISHED.again, WISHED.change, WISHED.keep, WISHED.refund, WISHED.cancel, SAYS_PAID, FAILED, DOUBT, SETTLED, RECEIVED, PROOF]) shorten(starts(kind));
  shorten((line) => isNoted(line) && ![PROOF, RECEIVED, SETTLED, WANTS_CASH].some((kind) => line.startsWith(kind)));
  return lines;
}
