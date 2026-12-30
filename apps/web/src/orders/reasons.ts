import type { Notice } from "./updates";

// Why the desk calls the team in, as the admin shows it with the chat. Everything about one order ends with its number.
export const REASON = {
  paid: (number: number) => `Payment proof for order #${number}`,
  claimed: (number: number) => `Says they paid for order #${number}`,
  cod: (number: number) => `Wants cash on delivery for order #${number}`,
  size: (number: number) => `Size to check for order #${number}`,
  cancelled: (number: number) => `Cancelled order #${number}`,
  cancel: (number: number) => `Wants to cancel order #${number}`,
  change: (number: number) => `Wants to change order #${number}`,
  refund: (number: number) => `Wants money back for order #${number}`,
  keep: (number: number) => `Wants to keep order #${number}`,
  again: (number: number) => `Asks again about order #${number}`,
};
const OUR_REASON = /^(?:Payment proof for|Says they paid for|Wants (?:cash on delivery|money back) for|Size to check for|Asks again about|Cancelled|Wants to (?:cancel|change|keep)) order #\d+/;
export const isDeskReason = (reason: string): boolean => OUR_REASON.test(reason);

// Whether they have their answer: by what they were told of the order, or once the team says so ("settled"). Money they
// want back needs a person, and so does another wish, unless it was done.
export function isAnswered(reason: string, number: number, by: Notice | "settled"): boolean {
  if (!isDeskReason(reason) || !reason.endsWith(` #${number}`)) return false;
  const is = (...kinds: (keyof typeof REASON)[]) => kinds.some((kind) => REASON[kind](number) === reason);
  if (by === "settled") return is("cancel", "refund", "change", "keep", "again");
  if (by === "changed") return is("change", "keep", "again");
  return by === "cancelled" ? !is("refund") : !is("cancel", "refund", "change");
}
