import { formatPrice } from "../agent/compose";
import { listed } from "../lib/listed";
import { moment } from "../lib/time-ago";
import { collectedOf, totalOf, type AdminOrder } from "./admin-order";
import type { Money } from "./money";
import { cameBackLine, claimedPaid, courierOwes, doubtsIn, hasProof, newAmounts, paidSoFar, paysAfterAll, proofAmounts, receivedPkr, saidYes, theirWish, unchecked } from "./notes";
import { awaitsYes, isHeld, missingDetails, orderTotal, wasBilled } from "./order";
import { nextComesTheParcel, updateFor, type Update } from "./updates";

// What the team does with an order next, for the top of its page.

export const STEPS = ["bill", "accept", "dispatch", "tracking", "deliver", "collect", "cancel", "reopen"] as const;
export type Step = (typeof STEPS)[number];
export type Next = {
  title: string;
  about: string[];
  // Where their screenshots don't say what the order costs, or something else speaks against them.
  warning: string | null;
  step: Exclude<Step, "tracking" | "cancel"> | null;
  // Empty for "accept": there it goes by what has arrived (money.ts).
  button: string;
  // What they asked for since. It needs an answer in the chat first: the parcel may not have to go out at all. `help`:
  // where on the page the team can do it.
  wish: { title: string; words: string; help: string | null } | null;
};
type Plain = Omit<Next, "warning" | "wish">;

const sumOf = (amounts: readonly number[]): number => amounts.reduce((all, amount) => all + amount, 0);

// Who pays the courier may send any part of it before.
function notTheTotal(order: AdminOrder): string | null {
  const amounts = proofAmounts(unchecked(order));
  const total = orderTotal(order);
  const sum = sumOf(amounts);
  if (order.cod || !amounts.length || amounts.includes(total) || sum === total || (order.deliveryFeePkr === null && sum > total)) return null;
  return `Their screenshot${amounts.length > 1 ? "s say" : " says"} ${listed(amounts.map(formatPrice))}, but the order costs ${formatPrice(total)}.`;
}

// What should be in the shop's account for it by now, going by what they have sent or said.
function expectedPkr(order: AdminOrder): number {
  const total = orderTotal(order);
  const before = receivedPkr(order);
  const news = unchecked(order);
  if (!claimedPaid(news)) return before ?? (order.cod ? 0 : total);
  // Who only says that it's paid means all of it.
  if (!proofAmounts(news).length) return total;
  const amounts = newAmounts(order);
  return amounts.includes(total) ? total : (before ?? 0) + sumOf(amounts);
}

export const moneyOf = (order: AdminOrder): Money => ({
  total: orderTotal(order),
  plusDelivery: order.deliveryFeePkr === null,
  before: receivedPkr(order) ?? 0,
  expected: expectedPkr(order),
  confirmed: !["draft", "placed"].includes(order.status),
});

const arrivedBefore = (order: AdminOrder): string[] => {
  const before = receivedPkr(order);
  return before ? [`${formatPrice(before)} had arrived before.`] : [];
};

// They have sent a payment for it, or say so: the account has to show it.
function toCheck(order: AdminOrder): Plain {
  const news = unchecked(order);
  const payment = claimedPaid(news) ? news : order;
  const shown = sumOf(newAmounts(order));
  const amount = order.cod ? (shown ? formatPrice(shown) : collectedOf(order)) : totalOf(order);
  return {
    title: `Check your account for ${amount}`,
    about: [
      ...paidSoFar(payment),
      ...(hasProof(payment) ? [] : ["They haven't sent a screenshot of it."]),
      ...(order.cod && receivedPkr(order) === null ? ["They had asked for cash on delivery."] : arrivedBefore(order)),
    ],
    step: "accept",
    button: "",
  };
}

function draft(order: AdminOrder): Plain {
  const missing = missingDetails(order.details);
  const needed = `their ${listed(missing)}`;
  // Without an address nothing can be sent, paid or not.
  const step = missing.length ? null : "accept";
  const button = "";
  if (hasProof(order)) {
    const check = toCheck(order);
    return { ...check, about: [...check.about, ...(missing.length ? [`Still missing: ${needed}. The bot has asked for it. You can also write it under Send to.`] : [])], step };
  }
  if (isHeld(order)) {
    return { title: "Look for the size on the shelf", about: [`The size they want isn't recorded. If you have it, the bot sends them your account numbers and the total: ${totalOf(order)}. If you don't, cancel the order.`], step: "bill", button: "I have it, send the account numbers" };
  }
  if (claimedPaid(order)) return { ...toCheck(order), step };
  if (missing.length) return { title: "They are still ordering", about: [`The bot is asking for ${needed}.`], step, button };
  if (awaitsYes(order)) return { title: "Waiting for them to confirm it", about: [`They want cash on delivery, and have the total: ${totalOf(order)}. The bot asked them to write "confirm". Until then no piece is kept for them.`], step, button };
  return { title: "Waiting for their payment", about: [wasBilled(order) ? `They have your account numbers and the total: ${totalOf(order)}.` : "They haven't got the total yet.", ...paidSoFar(order)], step, button };
}

const atTheDoor = (order: AdminOrder): string[] => {
  const received = receivedPkr(order);
  return order.cod ? [...(received ? [`${formatPrice(received)} has arrived.`] : []), `The courier collects ${collectedOf(order)}.`] : ["It's paid."];
};

const WISHES = {
  cancel: { title: "They want to cancel it", help: null },
  refund: { title: "They want their money back", help: null },
  change: { title: "They want to change it", help: "You can change a size under Pieces, and where the parcel goes under Send to." },
};

function plainly(order: AdminOrder): Plain {
  const { status, cod, tracking } = order;
  if (status === "shipped") {
    const news = paysAfterAll(order) ? [...paidSoFar(unchecked(order)), "If it has arrived, write it down below and tell the courier: they must not collect it again."] : [];
    return { title: "On the way", about: [...(order.shippedAt ? [`Dispatched on ${moment(order.shippedAt)}.`] : []), ...(cod ? atTheDoor(order) : []), ...news], step: "deliver", button: "Delivered" };
  }
  if (status === "delivered") {
    const title = order.deliveredAt ? `Delivered on ${moment(order.deliveredAt)}` : "Delivered";
    const sent = tracking ? [`Sent with ${tracking}.`] : [];
    if (courierOwes(order)) return { title, about: [...sent, `The courier collected ${collectedOf(order)}. Press the button once you have that money from them.`], step: "collect", button: "I have the cash" };
    return { title, about: sent, step: null, button: "" };
  }
  if (status === "cancelled") {
    return {
      title: `${order.shippedAt ? "The parcel came back" : "Cancelled"}${order.cancelledAt ? `${order.shippedAt ? "," : " on"} ${moment(order.cancelledAt)}` : ""}`,
      about: [...(order.cancelReason ? [order.cancelReason] : []), ...(claimedPaid(order) ? paidSoFar(order) : []), ...arrivedBefore(order)],
      step: "reopen",
      button: "Take it up again",
    };
  }
  if (status === "draft") return draft(order);
  if (paysAfterAll(order)) return toCheck(order);
  if (status !== "placed") return { title: "Pack it and give it to the courier", about: atTheDoor(order), step: "dispatch", button: "Dispatched" };
  return cod ? { title: `They want to pay the courier ${collectedOf(order)}`, about: [...arrivedBefore(order), ...(saidYes(order) ? ["They have confirmed the order in the chat."] : []), "Confirm it if that is fine with you."], step: "accept", button: "" } : toCheck(order);
}

// `cameBack`: their orders with cash on delivery whose parcels came back.
export function nextFor(order: AdminOrder, cameBack: readonly number[] = []): Next {
  const wish = theirWish(order);
  const amounts = ["draft", "placed", "cancelled"].includes(order.status) ? notTheTotal(order) : null;
  const here = !["shipped", "delivered", "cancelled"].includes(order.status);
  return {
    ...plainly(order),
    warning: [...(amounts ? [amounts] : []), ...doubtsIn(order), ...(here && order.cod && cameBack.length ? [`${cameBackLine(cameBack)} Better call them before you send this one.`] : [])].join(" ") || null,
    wish: here && wish && wish.kind !== "keep" ? { ...WISHES[wish.kind], words: wish.words } : null,
  };
}

export const UPDATES: Record<Exclude<Step, "bill" | "collect" | "reopen">, Update> = { accept: "confirmed", dispatch: "shipped", tracking: "shipped", deliver: "delivered", cancel: "cancelled" };

// Stands in a preview where the team's own words go: the tracking ID, the reason, or what has arrived and what is left.
export const TYPED = "…";
export type Previews = Record<Exclude<keyof typeof UPDATES, "accept"> | "all" | "part" | "none", string>;
// What the customer will read after each step, and once their payment is there: all of it, a part, or nothing yet.
export function previewsOf(order: AdminOrder): Previews {
  const preview = (step: keyof typeof UPDATES) => updateFor(UPDATES[step], { ...order, tracking: TYPED }, order.language, TYPED);
  const accepted = (cod: boolean, received: string) => nextComesTheParcel({ ...order, cod }, order.language, { received, rest: received || formatPrice(orderTotal(order)) });
  return { all: accepted(false, ""), part: accepted(true, TYPED), none: accepted(true, ""), dispatch: preview("dispatch"), tracking: preview("tracking"), deliver: preview("deliver"), cancel: preview("cancel") };
}
