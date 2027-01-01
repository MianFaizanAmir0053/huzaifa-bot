import type { Language } from "@huzaifa/contracts";
import { formatPrice } from "../agent/compose";
import { asksSize, parseSizeChart, sizeForChest } from "../agent/fit";
import { orderInStock } from "../agent/stock";
import { letterSize, sizeKey } from "../catalog/admin/validation";
import { codeKey } from "../catalog/codes";
import type { CatalogItem } from "../catalog/search";
import { productLabel } from "../catalog/styles";
import { offersCash, offersCashFor, type ShopSettings, type ShopStatus } from "../shop/settings";
import { sizePicker } from "../storefront/sizes";
import { isWhole, onTopOf, saysKnown } from "./address";
import { apartFromDetails, ASKS, holdsDetails, readDetails, splitChest, toldOnly, wantsSomething, withoutAddressCodes, type Told } from "./details";
import { doubtsAbout } from "./doubts";
import { aheadOf, forOrder, isSetAside, sizeIn } from "./holds";
import { cameBackLine, CHEST, claimedPaid, describeProof, doubtLine, doubtsIn, failedLine, hasFailed, hasProof, isAsked, lastWish, onlyRepeats, ordersNamed, paidSoFar, paysAfterAll, proofLine, receivedPkr, saidYes, saysPaidLine, WANTS_CASH, WISHED, wishLine, withNote, withNoted, type WishKind } from "./notes";
import {
  awaitsYes, deliveryFeeFor, fitsOf, HELD, isHeld, itemsTotal, lineFor, missingDetails, needsSizeCheck, NO_DETAILS, noteWith, ON_DELIVERY, orderFingerprint, orderTotal, sameLines, wasBilled, wishesIn, withLines, type Missing, type OrderDetails, type OrderLine, type SavedLine, type SavedOrder,
} from "./order";
import { lacksScreenshot, notYetPaid, onlyDone, referenceIn, saysDone, saysPaid, showsPayment, withoutPaid, withoutPayers, withoutShops } from "./paying";
import { readProof, type Proof } from "./proof";
import {
  agreement, asksIfDone, beyondNewAddress, choosesCash, choosesTransfer, demandsMoneyBack, dropsPieces, isElsewhere, namesOneThing, namesOrder, namesPiece, onlyChange, readByRules, readForm, readWithAi, repeatsBesides, repeatsOrder, saysCancel, swapsSize, wantsMoneyBack, wantsNewAddress, wantsOtherSize, wishAfterwards, wondersIfCancelled, type Again, type Change, type Model, type Reading, type Wish,
} from "./read";
import { REASON } from "./reasons";
import type { ChatOrders, OrderStore } from "./store";
import { nextComesTheParcel, onItsWay } from "./updates";
import { sizesSaid } from "./wanted";
import { asksBesides, asksForAccounts, complains, decidesToOrder } from "./words";
import {
  anotherProof, asksDetails, asksForPayment, asksForYes, askForProof, cashOnDelivery, cashOnlyUpTo, chestNoted, chestSaysOther, chestWanted, confirmCash, confirmToSend, dontPay, fewerPieces, howToCancel, isAboutOrder, lastOfIt, newTotalFirst, newTotalNow, noSuchSize, notCancelled, onePieceSoFar, orderCancelled, orderForOwner, orderOnDelivery, orderOneMore, orderOpening, orderSummary, paidBefore,
  passedOn, paymentReminder, proofFailed, proofForPast, proofReceived, sentAfterPayment, sizeCheckFirst, speaksOfOrder, stillMissing, takenOut, thanksForProof, waitingForPayment, whereToPay, whichSize, wholeAddress, withTheTeam, type Customer, type ProofKind,
} from "./texts";

// Takes an order in the chat from "order kar do" to the payment screenshot: it asks for the name and address, sends the
// total with the owner's accounts, and gives the team the order with the screenshot. Code does all of it, the AI only
// reads what a message or a picture says. Whatever fails here, the chat goes on as it does without orders: the team is
// called in.

export type DeskReply = {
  messages: string[];
  alert?: Alert;
  // What they asked besides: that is answered first, and these messages follow.
  rest?: string;
  // The picture or file they sent was the payment: it needs no other answer.
  seen?: boolean;
  // What still goes out when the rest of the message turns into an order, which has its own answer: all of this one, or
  // only these messages.
  keep?: true | string[];
  // Told with this message, for what is remembered about the customer.
  told?: { name?: string; location?: string };
  productIds: string[];
  outcome: string;
};
// For the owner's chat. `unsent`: what it says when the customer got nothing, because the owner has taken over the chat.
// `handoff`: the customer waits for the team now; otherwise it's only news. `quotes`: all they wrote stands in it, so the
// team needs no second alert for the rest of the message.
type Alert = { text: string; unsent: string; reason: string; handoff: boolean; quotes: boolean };
// `next`: what the team should do. `instead`: the same, when the customer got nothing.
type Notice = { heading: string; about?: readonly string[]; next?: string; instead?: string; reason?: string; handoff?: boolean; quotes?: boolean };

export type Picture = { base64: string; mimeType: string };
type Unopened = "photo" | "document";

export type DeskContext = {
  store: OrderStore;
  conversationId: string;
  shop: ShopSettings;
  status: ShopStatus;
  now: Date;
  language: Language;
  catalog: ReadonlyMap<string, CatalogItem>;
  customer: Customer;
  // Our last replies, the newest first, each as the messages it went out in.
  replies?: readonly (readonly string[])[];
  // The pieces the last of them showed or named: "L" or "ye wali" alone is about those.
  shownLast?: readonly string[];
  // The pieces of the message they quote with this one.
  quoted?: readonly string[];
  // What the customer wrote before this message, the newest first: the address may have come before the order did.
  earlier?: readonly string[];
  // Whether we asked for their chest in this chat.
  chestAsked?: boolean;
  // The catalog's stock is the till's own, as of now (agent/stock.ts).
  checkedNow?: boolean;
  // The website's address, when it has a public one: the team's alerts link to the order's page in the admin.
  siteUrl?: string;
  // Our last message with the accounts never reached them.
  accountsFailed?: boolean;
  // Whether the owner has written in this chat since then.
  ownerWrote?: (since: string) => Promise<boolean>;
  // Without it, rules read what they can.
  model?: Model;
  // How many ms the reply has left.
  timeLeft?: () => number;
};

const HOUR_MS = 60 * 60_000;
// An order nobody went on with. What they told us for it is used for the next one.
const OPEN_FOR_MS = 7 * 24 * HOUR_MS;
// After this they are no longer reminded of it below other answers.
const REMIND_FOR_MS = 24 * HOUR_MS;
// How long a screenshot still belongs to the order they placed last.
const PLACED_FOR_MS = 2 * 24 * HOUR_MS;
// How long they may still ask about it, or want it changed or cancelled.
const ASKED_FOR_MS = 14 * 24 * HOUR_MS;
// How long a payment may still come for an order they got the accounts for, also when it was cancelled since.
const BILLED_FOR_MS = 30 * 24 * HOUR_MS;
// They say the same once more: the team hears of it again when it hasn't answered for so long.
const TELL_AGAIN_AFTER_MS = 3 * HOUR_MS;
// Less time than this isn't worth asking the AI for.
const SHORTEST_LOOK_MS = 3_000;

// What can't be had, in one message: the ones after it matter more.
const asOne = (notes: readonly string[]): string[] => (notes.length ? [notes.join("\n")] : []);

const NOTHING: Reading = { told: {}, wants: "none", changes: [], rest: "" };

// A mobile number, or a bank account.
const LONG_NUMBER = /[\d۰-۹](?:[ -]?[\d۰-۹]){8,}/;

const WISHES = { cancel: "cancel it", refund: "get their money back", change: "change it", keep: "keep it after all" };
// Replies after which there is nothing more to say about the payment that came with the same message.
const SETTLED = /^order_(?:paid|claimed|cancelled|sold_out|\w+_asked)$/;

// Nothing in it but what the order goes to already.
const sameParcel = (told: Told, details: OrderDetails): boolean => (["name", "phone", "address", "city"] as const).every((field) => !told[field] || told[field].toLowerCase() === details[field]?.toLowerCase());

type Step = {
  cod: boolean;
  // Pieces were just taken: the customer sees them listed.
  taken?: boolean;
  // Their chest, when this message said it, and whether it said nothing else.
  chest?: number;
  onlyChest?: boolean;
  // The team has looked for the size.
  checked?: boolean;
  // They have confirmed an order with cash on delivery, after they read its total.
  agreed?: boolean;
};

export class OrderDesk {
  // What came with a message before its order was taken (setAside).
  private told: Told = {};
  private cash = false;
  // The owner is being told of the order with this very message.
  private announced = false;
  // The order whose total stands in the reply, until that goes out (sent).
  private telling: { id: string; fingerprint: string } | null = null;
  // The whole message, for the team.
  private words = "";
  // They don't want something, and nobody can tell whether it is the order.
  unclear = false;
  // Something couldn't be read or saved: what is known here may be out of date.
  private failing = false;

  private constructor(
    private readonly context: DeskContext,
    private order: SavedOrder | null,
    // Too old to go on with: it makes way for a new one.
    private stale: SavedOrder | null,
    // The one they placed last.
    private last: SavedOrder | null,
    // All before the open one, the newest first.
    private readonly earlier: readonly SavedOrder[],
    // Where the last parcel went.
    private known: OrderDetails | null,
    // The owner has written in this chat since the order was last changed. What they agreed on there, nobody knows here.
    private readonly ownerSince: boolean,
  ) {}

  // Null when the orders can't be read: the chat then goes on without them.
  static async at(context: DeskContext, loading?: Promise<ChatOrders>): Promise<OrderDesk | null> {
    const { store, conversationId, now, catalog, shop, accountsFailed, ownerWrote } = context;
    try {
      const loaded = await (loading ?? store.load(conversationId));
      const label = (order: SavedOrder) => withLabels(order, catalog, shop.storefront.sizeGuide);
      const earlier = loaded.earlier.map(label);
      const last = earlier.find(({ placedAt }) => placedAt !== null) ?? null;
      const draft = loaded.open && label(loaded.open);
      const fresh = draft !== null && now.getTime() - Date.parse(draft.updatedAt) < OPEN_FOR_MS;
      // What never reached them they weren't told.
      const open = fresh ? { ...draft, fingerprint: accountsFailed && wasBilled(draft) ? null : draft.fingerprint } : null;
      const stale = fresh ? null : draft;
      const known = [stale, ...earlier].find((order) => order?.details.name && order.details.address)?.details ?? null;
      const since = open?.updatedAt ?? last?.movedAt ?? last?.placedAt;
      const ownerSince = Boolean(since && (await ownerWrote?.(since).catch(() => false)));
      return new OrderDesk(context, open, stale, last, earlier, known, ownerSince);
    } catch (error) {
      console.error("Orders of the chat couldn't be read", { conversationId, error });
      return null;
    }
  }

  // The order they are making, if any.
  get open(): SavedOrder | null {
    return this.order;
  }

  // The numbers of their orders, which a reply may name.
  get numbers(): string[] {
    return [this.order, this.last].flatMap((order) => (order ? [String(order.number)] : []));
  }

  // What a reply may repeat: those numbers, and the ones in the tracking ID.
  get mayRepeat(): string[] {
    return [...this.numbers, ...(this.last?.tracking?.match(/\d{3,}/g) ?? [])];
  }

  // The number of an order that the team has moved on: of that one the bot may say that it is confirmed, or sent.
  get settled(): string | undefined {
    const order = this.lastWithin(ASKED_FOR_MS);
    return order && order.status !== "placed" ? String(order.number) : undefined;
  }

  // The team has written to them since: what it said counts more than what is known here.
  get teamWrote(): boolean {
    return this.ownerSince;
  }

  // What this message, or the picture in it, means for the order that is open. Null when it has nothing to do with it.
  // `unopened`: they sent a photo or a file with it that only the team can open.
  async hear(text: string, picture?: () => Promise<Picture | null>, unopened?: Unopened): Promise<DeskReply | null> {
    return this.safely("reading a message", async () => {
      this.words = text;
      const came = picture !== undefined || unopened !== undefined;
      const paid = await this.payment(text, picture ?? null, unopened);
      if (paid) return came ? { ...paid, seen: true } : paid;
      const own = this.clean(text);
      // Words under a picture are about it, unless we wait for their address.
      return came && !(this.order && this.missingFrom(this.order).length > 0 && holdsDetails(own)) ? null : this.listenTo(own);
    });
  }

  // The same where the bot gives no answers: the owner has taken over the chat, or they write too fast. Of a payment the
  // team hears all the same.
  async hearPayment(text: string, picture?: () => Promise<Picture | null>, unopened?: Unopened): Promise<DeskReply | null> {
    return this.safely("reading a payment", async () => {
      this.words = text;
      return this.payment(text, picture ?? null, unopened, true);
    });
  }

  // The reply goes out now. Until then nobody has told them the total, or where to pay it.
  async sent(): Promise<void> {
    const { telling } = this;
    this.telling = null;
    if (telling) await this.safely("noting that they got the total", () => this.context.store.tell(telling.id, telling.fingerprint));
  }

  // An order may come with everything at once: "L size, Ali Raza, House 5 Street 2 Lahore, 0300…". Whose parcel it is and
  // where it goes is kept for the order; the rest of the message, which says what they want, is given back.
  async setAside(message: string): Promise<string> {
    // "M order kar dein, cash on delivery": not "cash on delivery hai?".
    this.cash ||= choosesCash(message);
    const text = this.clean(message);
    if (!holdsDetails(text)) return message;
    const missing = missingDetails({ ...NO_DETAILS, ...this.told });
    const rules = readDetails(text, missing);
    // With labels nothing is left to guess: "Name: …, Address: …, Size: L".
    const form = rules.sure || !rules.labelled ? null : apartFromDetails(text);
    const model = form ? undefined : this.model();
    const read = rules.sure || !model ? null : await this.safely("reading the details with an order", () => readWithAi({ text, lines: [], missing, model }));
    // Without labels, only the AI can tell an address from the words of an order around it.
    const { phone, city } = rules.told;
    const all = rules.sure || (Boolean(rules.told.address && (rules.told.name || phone)) && !wantsSomething(text));
    const apart = read || all ? null : (form ?? apartFromDetails(text));
    this.told = { ...this.told, ...(read?.told ?? (apart ? readDetails(apart.details, missing).told : all || rules.labelled ? rules.told : toldOnly({ phone, city }))) };
    this.cash ||= read?.wants === "cash_on_delivery";
    return read ? read.rest : all ? "" : (apart?.rest ?? withoutAddressCodes(text).replace(/[ \t]+/g, " ").trim());
  }

  // This message says whose parcel it is and where it goes: nobody writes that only to look around.
  get toldParcel(): boolean {
    return Boolean(this.told.name && this.told.address);
  }

  // Pieces they want to order now, on top of what is in the order already. `onTop`: beside the same piece in another size.
  // `chest`: their own, in inches, when they told us. `colour`: one they want that isn't recorded for these pieces.
  // `uncounted`: there was a number in their message that nobody could place. `another`: beside what they placed before.
  async take(
    lines: readonly OrderLine[],
    { onTop = false, another = false, chest, colour, uncounted = false }: { onTop?: boolean; another?: boolean; chest?: number; colour?: string; uncounted?: boolean } = {},
  ): Promise<DeskReply | null> {
    if (!lines.length) return null;
    return this.safely("taking an order", async () => {
      const before = another ? null : this.placedAlready(lines, colour);
      if (before) return this.onceMore(before.order, this.words, before.asks, { offer: true });
      // "Phat gayi hai, dobara bhej dein" is for the team, not to be paid for once more.
      if (!another && !this.order && this.lastWithin(ASKED_FOR_MS) && complains(this.words)) return null;
      const { stale } = this;
      if (stale) {
        // One they say they have paid is for the team to look into.
        if (claimedPaid(stale)) await this.context.store.place(stale.id, paymentOf(stale), stale.internalNote ?? "");
        else await this.context.store.cancel(stale.id, awaitsYes(stale) ? "Not confirmed within 7 days" : "No payment within 7 days");
        this.stale = null;
      }
      const open = this.order;
      const base: OrderDetails = open?.details ?? { ...NO_DETAILS, ...this.known, note: null, phone: this.known?.phone ?? this.chatNumber() };
      // Between the address and the order may have stood our question for the size.
      const told = this.told;
      const earlier = base.address || told.address ? [] : (this.context.earlier ?? []).map((text) => this.clean(text)).filter(holdsDetails).slice(0, 2);
      if (earlier.length) {
        await this.setAside([...earlier].reverse().join("\n"));
        this.told = { ...this.told, ...told };
      }
      const all = withLines(open?.lines ?? [], lines, onTop);
      const note = noteWith(base.note, { words: this.told.note, chest: this.byChest(lines, open) ? chest : undefined, colour: colour && this.colourOf(lines, all, colour, base.note) });
      const { told: now, unclear } = onTopOf(base, this.told);
      const reply = await this.goOn(all, { ...base, ...now, note }, { cod: (open?.cod ?? false) || this.cash, taken: true });
      const { language } = this.context;
      const [line] = this.order?.lines.filter(({ productId }) => productId === lines[0]!.productId) ?? [];
      return { ...reply, messages: [...reply.messages, ...(uncounted && line ? [onePieceSoFar(line, language)] : []), ...(unclear ? [wholeAddress(language)] : [])], told: { name: now.name, location: now.city } };
    });
  }

  // "black", or "red, black (BDG Hoodie)" when the order has other pieces too.
  private colourOf(lines: readonly OrderLine[], all: readonly OrderLine[], colour: string, note: string | null): string {
    const others = all.some((line) => !lines.includes(line));
    if (!others) return colour;
    const names = new Set(lines.flatMap((line) => this.context.catalog.get(line.productId)?.name ?? []));
    const wish = `${colour} (${[...names].join(", ")})`;
    const { colour: before } = wishesIn(note);
    return !before || before.includes(wish) ? (before ?? wish) : `${before}, ${wish}`;
  }

  // The size of a piece in their order, which may have changed since they first named one.
  sizeOf(productId: string): string | undefined {
    const lines = (this.order ?? this.placed)?.lines.filter((line) => line.productId === productId) ?? [];
    return lines.length === 1 ? (lines[0]!.size ?? undefined) : undefined;
  }

  // What is still needed to send it. Of an address alone "House 5" isn't enough, until we have asked for the rest twice.
  private missingFrom({ details, fingerprint = null }: { details: OrderDetails; fingerprint?: string | null }): Missing[] {
    const { address } = details;
    const enough = !address || fingerprint !== null || address === this.known?.address || isWhole(address) || this.askedTwice();
    return missingDetails(enough ? details : { ...details, address: null });
  }

  private askedTwice(): boolean {
    const [last, before] = this.context.replies ?? [];
    return [last, before].every((reply) => reply?.some(asksDetails));
  }

  // What is known about their order, for the model that answers their questions. Without amounts, which it never types.
  about(): string | null {
    const order = this.order ?? this.lastWithin(ASKED_FOR_MS);
    if (!order) return null;
    const pieces = order.lines.map(({ name, size, quantity }) => `${name}${size ? `, size ${size}` : ""}${quantity > 1 ? ` × ${quantity}` : ""}`).join("; ");
    // What the team wrote since is newer than what we know.
    const since = this.ownerSince ? ". The team has written in this chat since then: go by what it wrote" : "";
    const theirs = order.lines.some(({ productId }) => {
      const product = this.context.catalog.get(productId);
      return product && isSetAside(product, order.id);
    });
    return `order #${order.number} (${pieces}): ${this.stateOf(order)}${theirs ? ". Its pieces are set aside for them, so the catalog no longer counts them" : ""}${since}`;
  }

  private stateOf(order: SavedOrder): string {
    if (order === this.order) {
      const missing = this.missingFrom(order);
      const paid = claimedPaid(order);
      if (missing.length) return `not complete, we still need their ${missing.join(", ")}${paid ? ". They say they have paid, and the team checks that" : ""}`;
      if (paid) return "they say they have paid. The team checks that, and we asked them for a screenshot. Until then nothing is sent";
      if (isHeld(order)) return "the team checks their size first, then sends them the payment account here";
      if (awaitsYes(order)) return 'they want cash on delivery and have the total, and we wait for them to write "confirm". Until then nothing is sent';
      return wasBilled(order) ? "they have the total and the payment account, and we wait for a screenshot of their payment. Until then nothing is sent" : "complete, but not paid yet. Until then nothing is sent";
    }
    const wish = lastWish(order);
    const wished = wish ? `. They asked to ${WISHES[wish]}: the team has been told, and answers that in this chat` : "";
    const day = order.movedAt ? ` on ${DAY.format(new Date(order.movedAt))}` : "";
    if (order.status === "shipped") return `dispatched${day}${order.tracking ? `, courier and tracking ID: ${order.tracking}` : ""}. On which day it arrives isn't known here${wished}`;
    if (order.status === "delivered") return `delivered${day}${wished}`;
    if (order.status !== "placed") {
      const agreed = receivedPkr(order) ? "has received a part of their payment, and they pay the courier the rest" : "has agreed to cash on delivery";
      return `the team ${order.cod ? agreed : "has received their payment"}. In working hours it dispatches the order and sends the tracking ID in this chat${paysAfterAll(order) ? ". They say they have paid since then, and the team checks that" : ""}${wished}`;
    }
    if (order !== this.placed) return `with the team since ${DAY.format(new Date(order.placedAt!))}. What became of it after that only the team knows${wished}`;
    if (hasProof(order)) return `their payment screenshot is with the team. In working hours it checks the payment, dispatches the order and sends the tracking ID in this chat${wished}`;
    if (claimedPaid(order)) return `they say they have paid, and the team checks that and answers them in this chat${wished}`;
    if (saidYes(order)) return `they have confirmed it, and pay the courier the full amount when the parcel arrives. In working hours the team dispatches the order and sends the tracking ID in this chat${wished}`;
    return order.cod ? `they want cash on delivery, and the team confirms that with them in this chat${wished}` : `with the team${wished}`;
  }

  // Below the answer to something else: what the order still waits for.
  reminder(): string | null {
    const { order } = this;
    const { language, now, replies = [] } = this.context;
    if (!order || this.failing) return null;
    if (this.unclear) return howToCancel(order.number, language);
    if (this.ownerSince || isHeld(order) || now.getTime() - Date.parse(order.updatedAt) > REMIND_FOR_MS) return null;
    if (replies.slice(0, 2).flat().some((text) => speaksOfOrder(text, order.number))) return null;
    const missing = this.missingFrom(order);
    if (missing.length) return stillMissing(order.number, missing, language, true);
    if (awaitsYes(order) && !claimedPaid(order)) return this.soldSince(order) ?? confirmToSend(order.number, language);
    return wasBilled(order) && !claimedPaid(order) ? (this.soldSince(order) ?? paymentReminder(order.number, language)) : null;
  }

  // Somebody else has bought what they were about to pay for: nobody may ask them for that money any more. Null while
  // all of it can still be had.
  private soldSince(order: SavedOrder): string | null {
    const { language } = this.context;
    const short = this.shortOf(order);
    if (!short.length) return null;
    const none = short.length === order.lines.length && short.every(({ left }) => !left);
    // Who pays the courier has no account to send it to.
    const next = awaitsYes(order) ? (none ? [] : [newTotalNow(order.number, language)]) : [none ? dontPay(order.number, language) : newTotalFirst(order.number, language)];
    return [...short.map(({ line, left }) => (left ? fewerPieces({ ...line, quantity: left }, language) : takenOut(line, language))), ...next].join("\n");
  }

  // The pieces of which there are fewer now than they ordered.
  private shortOf(order: SavedOrder): { line: SavedLine; left: number }[] {
    const guide = this.context.shop.storefront.sizeGuide;
    return order.lines.flatMap((line) => {
      const product = this.pieceOf(line, order);
      const left = (product && lineFor(product, line.size, line.quantity, guide)?.quantity) ?? 0;
      return left < line.quantity ? [{ line, left }] : [];
    });
  }

  // The pieces of which nothing is left for anybody else once they have theirs.
  private lastOnes(order: SavedOrder): SavedLine[] {
    return order.lines.filter((line) => {
      const product = this.pieceOf(line, order);
      const size = product && sizeIn(product.variants, line);
      return size !== undefined && size.stockQty > 0 && size.stockQty <= line.quantity;
    });
  }

  // "Mera order kab aayega?", without the AI: what it waits for, which the bot can tell them by itself.
  waitsFor(): string | null {
    const { language, status } = this.context;
    const { order, followed } = this;
    if (this.ownerSince) return null;
    if (order) {
      const missing = this.missingFrom(order);
      if (missing.length) return stillMissing(order.number, missing, language, true);
      if (claimedPaid(order)) return askForProof(language);
      if (awaitsYes(order)) return this.soldSince(order) ?? confirmToSend(order.number, language);
      return isHeld(order) ? sizeCheckFirst(language, status) : (this.soldSince(order) ?? sentAfterPayment(order.number, language));
    }
    if (!followed) return null;
    // They have paid something since the team agreed to cash on delivery: it looks at its account once more.
    const checked = !["placed", "confirmed", "packed"].includes(followed.status) || !paysAfterAll(followed);
    if (followed.status !== "placed" && checked) return this.movedOn(followed);
    if (hasProof(followed)) return withTheTeam(followed.number, language, status);
    if (claimedPaid(followed)) return passedOn(followed.number, "paid", language, status);
    if (saidYes(followed)) return orderOnDelivery(followed, language, status);
    return followed.cod ? cashOnDelivery(followed.number, language, status) : null;
  }

  // Where an order is that the team has moved on. Null when they have just read it: what they still want to know, the day
  // it arrives most likely, only the team can say.
  private movedOn(order: SavedOrder): string | null {
    const { language, replies: [last = []] = [] } = this.context;
    if (order.status === "confirmed" || order.status === "packed") return nextComesTheParcel(order, language);
    if (order.status !== "shipped") return null;
    const said = onItsWay(order, language);
    return last.some((message) => message.includes(order.tracking ?? said)) ? null : said;
  }

  private async safely<T>(what: string, task: () => Promise<T>): Promise<T | null> {
    try {
      return await task();
    } catch (error) {
      this.failing = true;
      console.error(`Order desk: ${what} failed`, { conversationId: this.context.conversationId, error });
      return null;
    }
  }

  // The AI, while there is time to ask it.
  private model(): Model | undefined {
    const { model, timeLeft } = this.context;
    const budgetMs = timeLeft?.();
    return model && (budgetMs === undefined || budgetMs >= SHORTEST_LOOK_MS) ? { ...model, ...(budgetMs === undefined ? {} : { budgetMs }) } : undefined;
  }

  // The shop's own wallet, or a number the money came from, is never the parcel's.
  private clean(text: string): string {
    const own = withoutShops(text, this.context.shop.paymentAccounts);
    return saysPaid(text) || showsPayment(text) ? withoutPayers(own) : own;
  }

  // A piece of the catalog as the order sees it: those set aside for it can still be had.
  private pieceOf({ productId }: Pick<OrderLine, "productId">, order: SavedOrder | null): CatalogItem | undefined {
    const product = this.context.catalog.get(productId);
    return product && order ? forOrder(product, order.id) : product;
  }

  private pickerOf(line: Pick<OrderLine, "productId">, order: SavedOrder | null) {
    const product = this.pieceOf(line, order);
    return product ? sizePicker(product, this.context.shop.storefront.sizeGuide) : null;
  }

  // Does the chest decide the size of one of these?
  private byChest(lines: readonly OrderLine[], order: SavedOrder | null): boolean {
    return lines.some((line) => this.pickerOf(line, order)?.measure === "chest");
  }

  // The number they write from, as the parcel's until they give another.
  private chatNumber(): string | null {
    const { phoneNumber, chatId } = this.context.customer;
    const digits = phoneNumber ?? (chatId.endsWith("@c.us") ? chatId.slice(0, -"@c.us".length) : "");
    return /^\d{10,15}$/.test(digits) ? digits : null;
  }

  // ---- For the team.

  private notice(order: SavedOrder, { heading, about = [], next = "", instead = next, reason = "", handoff = false, quotes = false }: Notice): Alert {
    const { customer, siteUrl } = this.context;
    const page = siteUrl ? `Its page: ${siteUrl}/admin/orders/${order.id}` : "";
    const text = (...below: string[]) => orderForOwner(order, customer, heading, [...about, ...[...below, page].filter(Boolean)]);
    return { text: text(next, handoff ? STEPS_BACK : ""), unsent: text([UNSENT, instead].filter(Boolean).join(" "), RESUME), reason, handoff, quotes };
  }

  // In their own words, so that nothing they wrote is lost.
  private quoted(): string[] {
    return this.words ? [`They wrote: "${this.words.slice(0, MAX_QUOTE)}"`] : [];
  }

  private get quotesAll(): boolean {
    return this.words !== "" && this.words.length <= MAX_QUOTE;
  }

  // The order with more lines in its note. They are saved with whatever becomes of it next.
  private noted(order: SavedOrder, ...lines: string[]): SavedOrder {
    const noted = { ...order, internalNote: withNote(order, ...lines) };
    if (this.order === order) this.order = noted;
    if (this.stale === order) this.stale = noted;
    if (this.last === order) this.last = noted;
    return noted;
  }

  // Both say what the owner should know when the table couldn't be written: the customer has paid all the same.
  private async keepNote(order: SavedOrder): Promise<string[]> {
    const done = await this.safely("saving an order's note", async () => {
      await this.context.store.setNote(order.id, order.internalNote ?? "");
      return true;
    });
    return done ? [] : [UNSAVED];
  }

  // From here on only the team changes it.
  private async toTheTeam(order: SavedOrder): Promise<{ order: SavedOrder; unsaved: string[] }> {
    const { store, now } = this.context;
    const note = order.internalNote ?? "";
    const done = await this.safely("handing an order to the team", async () => {
      // Somebody closed it meanwhile: what the customer did is noted all the same.
      if (!(await store.place(order.id, paymentOf(order), note))) await store.setNote(order.id, note);
      return true;
    });
    const placed: SavedOrder = { ...order, status: "placed", placedAt: now.toISOString() };
    this.order = null;
    this.stale = null;
    this.telling = null;
    this.last = placed;
    this.known = order.details;
    return { order: placed, unsaved: done ? [] : [UNSAVED] };
  }

  // The order as it stands by now, with what this message has added to its note: the team has taken or cancelled it while
  // the bot was answering.
  private async asItStands(before: SavedOrder): Promise<SavedOrder> {
    const { catalog, conversationId, shop, store } = this.context;
    const { open, earlier } = await store.load(conversationId);
    const now = [open, ...earlier].find((order) => order?.id === before.id) ?? before;
    const order = withLabels({ ...now, internalNote: withNoted(now, before) }, catalog, shop.storefront.sizeGuide);
    this.order = null;
    this.telling = null;
    this.last = order;
    return order;
  }

  // Then what they want is for the team to do.
  private async takenMeanwhile(before: SavedOrder, wants: "cancel" | "change"): Promise<DeskReply> {
    const order = await this.asItStands(before);
    if (wants === "change" || order.status !== "cancelled") return this.passOn(order, this.words, { wants, rest: "" });
    return { messages: [orderCancelled(order.number, this.context.language)], keep: true, productIds: [], outcome: "order_cancelled" };
  }

  private within(order: SavedOrder, ms: number): boolean {
    return this.context.now.getTime() - Date.parse(order.updatedAt) < ms;
  }

  // ---- A message.

  private async listenTo(message: string): Promise<DeskReply | null> {
    if (!message) return null;
    const paid = demandsMoneyBack(message) ? this.paidOne() : null;
    if (paid) return this.passOn(await this.handOver(paid), message, wishAfterwards(message, null, false)!);
    const { stale } = this;
    if (stale && asksForAccounts(message) && !this.shownBesides(stale).length) {
      // They want to pay for the one they had left lying: it goes on from there, if it can still be had.
      this.order = { ...stale, fingerprint: null };
      this.stale = null;
    }
    const { order: open } = this;
    if (!open) return this.afterPlaced(message);
    const { language, status } = this.context;
    const missing = this.missingFrom(open);
    const elsewhere = this.shownBesides(open);
    const yes = !missing.length && !elsewhere.length ? this.theirYes(open, message) : null;
    if (yes) return { ...(await this.goOn(open.lines, open.details, { cod: true, agreed: true })), ...(yes.rest ? { rest: yes.rest } : {}) };
    const { chest, text } = this.chestFor(open, message, elsewhere);
    const sizes = chest === undefined && wantsOtherSize(text) && !elsewhere.length ? this.sizesFor(open) : null;
    if (sizes) return { messages: [sizes], productIds: productsOf(open), outcome: "order_size_asked", keep: true };
    const known = text !== "" && saysKnown(text, open.details);
    const reading = text && !known ? await this.read(text, open, missing, elsewhere) : NOTHING;
    // Saved for them once, but the reply with the total never went out.
    const unsent = !missing.length && open.fingerprint === null && !claimedPaid(open);
    if (!reading) return unsent && !this.ownerSince && !this.unclear ? { ...(await this.goOn(open.lines, open.details, { cod: open.cod })), rest: message } : null;
    // The AI knows more ways to say it than the rules do (paying.ts).
    const claims = reading.wants === "paid" && !claimedPaid(open) && !notYetPaid(text);
    const order = claims ? this.noted(open, saysPaidLine(this.words)) : open;
    const { told, unclear } = onTopOf(order.details, reading.told);
    // "Address change karna hai", or a part of it that nobody can place: we need all of it.
    const newAddress = order.details.address !== null && !told.address && (unclear || wantsNewAddress(text));
    const left = newAddress ? beyondNewAddress(reading.rest) : reading.rest;
    // "Chest 42", when the size of another piece was asked as well, is for that one too.
    const rest = left || (chest !== undefined && this.askedOtherSize(order)) ? { rest: withTheirChest(chest, left) } : {};
    const productIds = productsOf(order);
    const reply = (messages: string[], outcome: string): DeskReply => ({ messages, outcome, productIds, ...rest });

    if (reading.wants === "cancel") return { ...(await this.cancel(order)), ...rest };
    if (reading.wants === "keep") {
      const waits = this.waitsFor();
      return waits ? reply([`${notCancelled(order.number, language)}\n\n${waits}`], "order_kept") : null;
    }

    const { lines, notes, changed } = this.change(order, reading.changes);
    // The only piece was taken out.
    if (changed && !lines.length) return { ...(await this.cancel(order)), ...rest };
    const details = { ...order.details, ...told, note: noteWith(order.details.note, { words: told.note, chest }) };
    const cod = claimedPaid(order) ? order.cod : reading.wants === "cash_on_delivery" || (order.cod && reading.wants !== "accounts_again" && !choosesTransfer(text));
    const others = changed || cod !== order.cod || (["name", "phone", "address", "city"] as const).some((field) => details[field] !== order.details[field]) || Boolean(told.note);
    const asked = newAddress ? [wholeAddress(language)] : [];
    if (others || details.note !== order.details.note) {
      const next = await this.goOn(lines, details, { cod, chest, onlyChest: !others });
      const keep = next.keep === true || [...asOne(notes), ...(next.keep ?? []), ...asked];
      return { ...next, messages: [...asOne(notes), ...next.messages, ...asked], ...rest, keep, told: { name: told.name, location: told.city } };
    }
    if (claims) return { ...(await this.claim(order, hasFailed(order) || lacksScreenshot(text), false)), ...rest };
    if (notes.length || newAddress) return { ...reply([...asOne(notes), ...asked], newAddress ? "order_details" : "order_size_gone"), keep: [...asOne(notes), ...asked] };

    const { wants } = reading;
    // Their name and address, which the order has already.
    const again = wants === "none" && (known || Object.keys(toldOnly(reading.told)).length > 0);
    if (missing.length) {
      const asks = wants === "accounts_again" || wants === "paid" || wants === "ok" || again;
      return asks ? reply([stillMissing(order.number, missing, language)], "order_details") : null;
    }
    if (unsent && (!this.ownerSince || wants === "accounts_again")) return { ...(await this.goOn(lines, details, { cod })), ...rest };
    const waits = again ? this.waitsFor() : null;
    if (waits) return reply([waits], "order_unchanged");
    if (isHeld(order)) {
      // The team has written since, and now they are to pay.
      if (this.ownerSince) return wants === "accounts_again" ? { ...(await this.goOn(lines, details, { cod, checked: true })), ...rest } : null;
      return wants === "none" ? null : reply([sizeCheckFirst(language, status)], "order_size_check");
    }
    if (awaitsYes(order) && !claimedPaid(order)) {
      // "Ok, kal bataunga", or "COD" once more: only a plain yes places it. The total is looked at anew.
      const asks = wants === "cash_on_delivery" || (wants === "ok" && !this.ownerSince);
      return asks ? { ...(await this.goOn(lines, details, { cod: true })), ...rest } : null;
    }
    // "Ok" may answer what the team wrote.
    if (!["accounts_again", "paid", "ok"].includes(wants) || (this.ownerSince && wants === "ok")) return null;
    // Before they pay: can it still be had, and at that price?
    const now = await this.goOn(lines, details, { cod });
    if (now.outcome !== "order_unchanged") return { ...now, ...rest };
    if (wants === "accounts_again") return reply([this.whereToPay(order)], "order_accounts");
    return reply([claimedPaid(order) || onlyDone(text) ? askForProof(language) : waitingForPayment(language)], "order_waits_for_payment");
  }

  // They confirm the order with cash on delivery that we asked them about. "Ok" counts only right below that question:
  // after another answer of ours, or the team's, it may be about that.
  private theirYes(order: SavedOrder, message: string) {
    if (!awaitsYes(order) || claimedPaid(order)) return null;
    const yes = agreement(message.replace(new RegExp(String.raw`#?\s*${order.number}(?!\d)`), " "));
    const [last = []] = this.context.replies ?? [];
    const asked = !this.ownerSince && last.some((said) => asksForYes(said, order.number));
    return yes && (yes.how === "confirm" || asked) ? yes : null;
  }

  // Null when the message has nothing to do with the order.
  private async read(text: string, order: SavedOrder, missing: readonly Missing[], elsewhere: readonly string[]): Promise<Reading | null> {
    const reading = await this.readAny(text, order, missing, elsewhere);
    return reading?.wants === "cancel" ? this.whatTheyCancel(reading, text, order, elsewhere) : reading;
  }

  private async readAny(text: string, order: SavedOrder, missing: readonly Missing[], elsewhere: readonly string[]): Promise<Reading | null> {
    const rules = readByRules(text, missing);
    if (rules.sure) return rules;
    const sizeAsked = this.askedOtherSize(order);
    const [line, ...more] = order.lines;
    const kind = (line && this.pickerOf(line, order)?.kind) ?? null;
    const change = line && !more.length ? onlyChange(text, kind) : null;
    if (change) return sizeAsked || elsewhere.length ? null : { ...NOTHING, changes: [change] };
    const swap = sizeAsked || elsewhere.length ? null : swapsSize(text);
    const swapped = swap ? order.lines.flatMap(({ size }, index) => (size && sizeKey(size) === sizeKey(swap.from) ? [index + 1] : [])) : [];
    if (swap && swapped.length === 1) return { ...NOTHING, changes: [{ piece: swapped[0]!, size: swap.to, remove: false }] };
    const form = more.length || sizeAsked || elsewhere.length ? null : readForm(text, missing, kind);
    if (form) return form;
    const dropped = elsewhere.length || namesOrder(text) ? [] : dropsPieces(text, order.lines.map(({ productId }) => this.context.catalog.get(productId)));
    if (dropped.length) return { ...NOTHING, changes: dropped.map((piece) => ({ piece, remove: true })) };
    if (isElsewhere(text, missing)) return null;
    const model = this.model();
    if (!model) return rules;
    try {
      const read = await readWithAi({ text, lines: order.lines, missing, sizeAsked, shown: elsewhere, model });
      // Plain enough, whatever the AI makes of it.
      if (read.wants === "none" && asksForAccounts(text)) return { ...read, wants: "accounts_again", rest: asksForAccounts(read.rest) ? "" : read.rest };
      // "COD nahi, online kar dunga."
      return read.wants === "cash_on_delivery" && choosesTransfer(text) ? { ...read, wants: "ok" } : read;
    } catch (error) {
      console.error("The order's message was read by rules only", { conversationId: this.context.conversationId, error });
      return rules;
    }
  }

  // "Order cancel kar dein" is about all of it. "Ye nahi chahiye" and "rehne dein" are about the piece they quote, or
  // about whatever our last reply was: the order, when that spoke of nothing else.
  private whatTheyCancel(reading: Reading, text: string, order: SavedOrder, elsewhere: readonly string[]): Reading | null {
    const { quoted = [], replies = [] } = this.context;
    if (namesOrder(text)) return reading;
    const pieces = order.lines.flatMap(({ productId }, index) => (quoted.includes(productId) ? [index + 1] : []));
    if (pieces.length) return pieces.length === order.lines.length ? reading : { ...reading, wants: "none", changes: pieces.map((piece) => ({ piece, remove: true })) };
    const [last = []] = replies;
    const onlyOrder = !elsewhere.length && last.length > 0 && last.every((message) => isAboutOrder(message, order.number));
    if (!quoted.length && (saysCancel(text) || onlyOrder) && !namesOneThing(text, order.lines.length > 1)) return reading;
    this.unclear = true;
    return null;
  }

  // The other sizes that the order's only piece can be had in, as a question.
  private sizesFor(order: SavedOrder): string | null {
    const [line, ...more] = order.lines;
    if (!line || more.length) return null;
    const open = (this.pickerOf(line, order)?.choices ?? []).filter(({ state }) => state !== "gone").map(({ label }) => label);
    return open.some((label) => label !== line.size) ? whichSize(order.number, line.name, open, this.context.language) : null;
  }

  // The pieces our last reply was about that aren't in the order: a size or "ye" alone means one of those.
  private shownBesides(order: SavedOrder): string[] {
    const ordered = new Set(order.lines.map(({ productId }) => productId));
    return (this.context.shownLast ?? []).filter((id) => !ordered.has(id)).flatMap((id) => this.context.catalog.get(id) ?? []).map(productLabel);
  }

  // Our last reply asked which size of something else they want, also when it was about this order besides.
  private askedOtherSize(order: SavedOrder): boolean {
    const [last = []] = this.context.replies ?? [];
    return last.some((message) => asksSize([message]) && !speaksOfOrder(message, order.number));
  }

  // Our last reply asked which size this order is to have.
  private askedItsSize(order: SavedOrder): boolean {
    const [last = []] = this.context.replies ?? [];
    return last.some((message) => asksSize([message]) && speaksOfOrder(message, order.number));
  }

  // Their chest, when this message says it for the order, and the message without it. A number alone answers what we asked
  // last, which may have been about another piece.
  private chestFor(order: SavedOrder, message: string, elsewhere: readonly string[]): { chest?: number; text: string } {
    if (!this.byChest(order.lines, order)) return { text: message };
    return splitChest(message, Boolean(this.context.chestAsked) && !elsewhere.length && !this.askedOtherSize(order));
  }

  // The pieces with what they want changed, in the number they ask for: goOn says when there are fewer. `notes`: what
  // can't be had.
  private change(order: SavedOrder, changes: readonly Change[]): { lines: OrderLine[]; notes: string[]; changed: boolean } {
    const { language, shop } = this.context;
    const guide = shop.storefront.sizeGuide;
    const notes: string[] = [];
    const extras: OrderLine[] = [];
    let changed = false;
    const refuse = (line: SavedLine, asked: string | undefined) => {
      const open = (this.pickerOf(line, order)?.choices ?? []).filter(({ state }) => state !== "gone").map(({ label }) => label);
      if (asked && open.length) notes.push(noSuchSize(order.number, line.name, asked, open, language));
    };
    const wanted = (line: SavedLine, size: string | null, quantity: number): OrderLine | null => {
      const product = this.pieceOf(line, order);
      const found = product && lineFor(product, size, quantity, guide);
      return found ? { ...found, quantity } : null;
    };
    const lines = order.lines.flatMap((line, index): OrderLine[] => {
      const its = changes.filter(({ piece }) => piece === index + 1);
      for (const { size, quantity = 1 } of its.filter(({ extra }) => extra)) {
        const extra = wanted(line, size ?? line.size, quantity);
        // One more of what is ordered already.
        const same = extra && order.lines.find((other) => other.productId === extra.productId && other.size === extra.size);
        if (extra) extras.push(same ? { ...extra, quantity: same.quantity + quantity } : extra);
        else refuse(line, size);
      }
      const change = its.findLast(({ extra }) => !extra);
      if (!change) return [line];
      if (change.remove) {
        changed = true;
        return [];
      }
      const now = wanted(line, change.size ?? line.size, change.quantity ?? line.quantity);
      if (!now) {
        refuse(line, change.size);
        return [line];
      }
      if (now.size === line.size && now.quantity === line.quantity) return [line];
      changed = true;
      return [now];
    });
    return { lines: withLines(lines, extras, true), notes, changed: changed || extras.length > 0 };
  }

  // The order they placed last, while a payment may still come for it.
  private get placed(): SavedOrder | null {
    return this.lastWithin(PLACED_FOR_MS);
  }

  // The one whose way can be told here: lately placed, or moved on by the team since.
  private get followed(): SavedOrder | null {
    const order = this.lastWithin(ASKED_FOR_MS);
    return order && (order === this.placed || order.status !== "placed") ? order : null;
  }

  private lastWithin(ms: number): SavedOrder | null {
    const { last } = this;
    return last?.placedAt && last.status !== "cancelled" && this.context.now.getTime() - Date.parse(last.placedAt) < ms ? last : null;
  }

  // What can still be about the order they placed: the account, when they chose cash and want to pay by transfer after
  // all, something to change or cancel, "ok, confirm kar dein", and the chest we asked for with it.
  private async afterPlaced(message: string): Promise<DeskReply | null> {
    const order = this.lastWithin(ASKED_FOR_MS);
    if (!order) return null;
    const { language } = this.context;
    const productIds = productsOf(order);
    const lately = order === this.placed;
    if (lately && order.cod && !claimedPaid(order) && receivedPkr(order) === null && (asksForAccounts(message) || choosesTransfer(message))) return { messages: [this.whereToPay(order)], productIds, outcome: "order_accounts" };
    const elsewhere = this.shownBesides(order);
    const alone = !elsewhere.length && !this.askedOtherSize(order);
    // Days later, or when they have paid: only the team knows what is still to be paid.
    if (alone && order.status !== "delivered" && asksForAccounts(message)) return this.passOn(order, message, { wants: "again", rest: "" });
    const free = lately && alone;
    const [line, ...more] = order.lines;
    const kind = line && !more.length ? (this.pickerOf(line, order)?.kind ?? null) : null;
    // The team has taken it since we asked for the size: what they answer isn't another order.
    const answersSize = lately && this.askedItsSize(order) && !ASKS.test(message) && (sizesSaid(message, true).length > 0 || onlyChange(message, kind)?.size !== undefined);
    if (answersSize) return this.passOn(order, message, { wants: "change", rest: "" });
    const again = this.asksAgain(order, repeatsOrder(message, order, this.piecesOf(order)), alone);
    if (again) return this.onceMore(order, message, again.asks, { offer: again.offers && decidesToOrder(message) });
    const { wants, rest, sure } = readByRules(message, []);
    if (wants === "keep" && sure) return this.isntCancelled(order, message, "");
    const wish = wishAfterwards(message, kind, free);
    if (wish) return this.passOn(order, message, wish);
    // "Aik aur order kar dein", as we told them to write.
    const another = free && !more.length && decidesToOrder(message) ? onlyChange(message, kind) : null;
    if (another?.extra) return this.oneMore(line!, another);
    if (wants === "keep") return this.isntCancelled(order, message, rest);
    const partly = repeatsBesides(message, order, this.piecesOf(order));
    if (partly && this.asksAgain(order, partly, alone)) return this.onceMore(order, message, partly.asks, { rest: partly.rest });
    if (!free) return null;
    const { chest, text } = this.chestFor(order, message, elsewhere);
    const noted = chest === undefined ? "" : `${CHEST}: ${chest} in`;
    if (!noted || chest === wishesIn(order.details.note).chest || order.internalNote?.includes(noted)) return null;
    const measured = this.noted({ ...order, details: { ...order.details, note: noteWith(order.details.note, { chest }) } }, noted);
    await this.keepNote(measured);
    return {
      messages: [chestNoted(order.number, chest!, language)],
      alert: this.notice(measured, { heading: `🛒 Order #${order.number}: they sent their chest measurement`, about: this.toCheck(measured) }),
      ...(text ? { rest: withTheirChest(chest, text) } : {}),
      keep: true,
      productIds,
      outcome: "order_chest",
    };
  }

  // "Order confirm kar dein", "ye jaldi bhijwa dein": the order they placed, unless something else may be meant.
  // `offers`: they may want one more of it, too.
  private asksAgain(order: SavedOrder, again: Again | null, alone: boolean): (Again & { offers: boolean }) | null {
    if (!again || order.status === "delivered") return null;
    // What the team wrote since may have the answer: the tracking ID, say.
    if (this.ownerSince && asksIfDone(this.words)) return null;
    const { replies: [last = []] = [] } = this.context;
    const aboutIt = last.some((said) => speaksOfOrder(said, order.number));
    const hurries = again.hurries && again.asks !== "change";
    // After other pieces, or a question of ours about something else, it may be the answer to that.
    if (!alone) return hurries && (again.names || namesOrder(this.words)) ? { ...again, offers: false } : null;
    if (!aboutIt && last.some((said) => /[?؟]/.test(said))) return hurries ? { ...again, offers: false } : null;
    if (!hurries && this.meansAnother(order)) return null;
    return again.sure || aboutIt ? { ...again, offers: !aboutIt } : null;
  }

  // Days later "BDG hoodie order kar dein" is for another one, and so is "order kar dein" below its card.
  private meansAnother(order: SavedOrder): boolean {
    return order !== this.placed && (namesPiece(this.words, this.piecesOf(order)) || order.lines.some(({ productId }) => this.context.shownLast?.includes(productId)));
  }

  // An order for nothing but what they placed already, however they word it. Null when it goes to somebody else, too.
  private placedAlready(lines: readonly OrderLine[], colour: string | undefined): { order: SavedOrder; asks: Again["asks"] } | null {
    const order = this.order ? null : this.lastWithin(ASKED_FOR_MS);
    if (!order || order.status === "delivered" || this.meansAnother(order)) return null;
    const ordered = lines.map((line) => order.lines.filter(({ productId }) => productId === line.productId));
    if (ordered.some((its) => !its.length) || !sameParcel(this.told, order.details)) return null;
    const same = lines.every((line, index) => ordered[index]!.some(({ size, quantity }) => size === line.size && quantity === line.quantity));
    return { order, asks: same && (!colour || wishesIn(order.details.note).colour?.includes(colour)) ? "nothing" : "change" };
  }

  private piecesOf(order: SavedOrder): (CatalogItem | undefined)[] {
    return order.lines.map(({ productId }) => this.context.catalog.get(productId));
  }

  // They asked to cancel it, or for their money: "confirm kar dein" may well be about that.
  private wantsOut(order: SavedOrder): boolean {
    return ["cancel", "refund"].includes(lastWish(order) ?? "");
  }

  private async oneMore({ productId, size }: SavedLine, { size: other, quantity = 1 }: Change): Promise<DeskReply | null> {
    const { catalog, shop } = this.context;
    const product = catalog.get(productId);
    const line = product && lineFor(product, other ?? size, quantity, shop.storefront.sizeGuide);
    return line ? this.take([{ ...line, quantity }], { another: true }) : null;
  }

  // No second order for it: they hear where the first one stands, and the team of whatever is new. `offer`: and how to
  // order one more.
  private async onceMore(order: SavedOrder, message: string, asks: Again["asks"], { offer = false, rest = "" }: { offer?: boolean; rest?: string } = {}): Promise<DeskReply> {
    const waits = asks === "nothing" && order === this.followed && !this.wantsOut(order) ? this.waitsFor() : null;
    if (!waits) return this.passOn(order, message, { wants: asks === "change" ? "change" : "again", rest });
    const said = offer && order.lines.length === 1 ? `${waits}\n\n${orderOneMore[this.context.language]}` : waits;
    return { messages: [said], productIds: productsOf(order), outcome: "order_unchanged", keep: true, ...(rest ? { rest } : {}) };
  }

  // "Cancel mat karna", "mera order cancel to nahi hua?"
  private async isntCancelled(order: SavedOrder, message: string, rest: string): Promise<DeskReply> {
    const out = this.wantsOut(order);
    if (out && wondersIfCancelled(message)) return this.passOn(order, message, { wants: "cancel", rest: "" });
    const waits = order === this.followed && !out ? this.waitsFor() : null;
    if (!waits) return this.passOn(order, message, { wants: "keep", rest });
    return { messages: [`${notCancelled(order.number, this.context.language)}\n\n${waits}`], productIds: productsOf(order), outcome: "order_kept", keep: true, ...(rest ? { rest } : {}) };
  }

  // The parcel may be packed already: the team decides, and hears of it in the customer's own words.
  private async passOn(order: SavedOrder, message: string, { wants, rest }: Wish): Promise<DeskReply> {
    const { language, status } = this.context;
    const { number } = order;
    const reply = (messages: string[]): DeskReply => ({ messages, productIds: productsOf(order), outcome: `order_${wants}_asked`, keep: true, ...(rest ? { rest } : {}) });
    const { told, sure } = readDetails(message);
    // What they told us before, once more.
    const same = wants === "change" && ((sure && sameParcel(told, order.details)) || saysKnown(message, order.details));
    const waits = same && order === this.placed && order.status === "placed" ? this.waitsFor() : null;
    if (waits) return { ...reply([waits]), outcome: "order_unchanged" };
    const money = wants === "cancel" && wantsMoneyBack(message);
    const messages = [passedOn(number, money ? "cancel_refund" : wants === "again" ? "change" : wants, language, status, ["shipped", "delivered"].includes(order.status)), ...(wants === "change" && !told.address && wantsNewAddress(message) ? [wholeAddress(language)] : [])];
    // Once is enough, unless nobody has answered them for hours.
    const wishes = money ? (["cancel", "refund"] as const) : [wants];
    const words = this.words || message;
    const toldThem = (wish: WishKind) => isAsked(order, wish === "change" || wish === "again" ? wishLine(wish, words) : WISHED[wish]);
    // Where to send their money back is news, however often they asked for it.
    const news = LONG_NUMBER.test(words) && !wishes.some((wish) => isAsked(order, wishLine(wish, words)));
    if (this.within(order, TELL_AGAIN_AFTER_MS) && !news && wishes.every(toldThem)) return reply(messages);
    const noted = this.noted(order, ...wishes.map((wish) => wishLine(wish, words)));
    await this.keepNote(noted);
    return {
      ...reply(messages),
      alert: this.notice(noted, {
        heading: `${{ cancel: "❌", refund: "↩️", change: "✏️", keep: "👍", again: "💬" }[wants]} Order ${named(order)}: they ${wants === "again" ? "ask about it again" : `want to ${WISHES[wants]}`}${money ? ` and ${WISHES.refund}` : ""}`,
        about: [...this.quoted(), ...paidSoFar(order)],
        next: `Please answer them in that chat. The order above is as it was before${wants === "change" ? ": you can change a size or where it goes in the admin under Orders" : ""}.`,
        reason: REASON[wants](number),
        handoff: true,
        quotes: this.quotesAll,
      }),
    };
  }

  private async cancel(order: SavedOrder): Promise<DeskReply> {
    const { store, language } = this.context;
    // Where money may be on its way, only the team can say what becomes of it.
    if (claimedPaid(order) || hasFailed(order)) return this.passOn(await this.handOver(order), this.words, { wants: "cancel", rest: "" });
    if (!(await store.cancel(order.id, "Cancelled by the customer in the chat"))) return this.takenMeanwhile(order, "cancel");
    this.order = null;
    this.telling = null;
    return {
      messages: [orderCancelled(order.number, language)],
      // Only the team that was told of it needs to know.
      ...(order.fingerprint ? { alert: this.notice(order, { heading: `❌ Order #${order.number} was cancelled by the customer`, reason: REASON.cancelled(order.number) }) } : {}),
      keep: true,
      productIds: [],
      outcome: "order_cancelled",
    };
  }

  // An open order that they say they have paid leaves their hands. One without an address can't be sent.
  private async handOver(order: SavedOrder): Promise<SavedOrder> {
    if (order.status !== "draft") return order;
    if (order === this.stale || !this.missingFrom(order).length) return (await this.toTheTeam(order)).order;
    if (!(await this.context.store.cancel(order.id, "Cancelled by the customer in the chat"))) return this.asItStands(order);
    this.order = null;
    this.telling = null;
    return { ...order, status: "cancelled" };
  }

  // ---- The order as it is now: saved, and the next step.

  private async goOn(wanted: readonly OrderLine[], details: OrderDetails, { cod: wantsCash, taken = false, chest, onlyChest = false, checked = false, agreed = false }: Step): Promise<DeskReply> {
    const { catalog, language, shop, status, store } = this.context;
    const before = this.order;
    const paid = before !== null && claimedPaid(before);
    const notes: string[] = [];
    // Stock may have changed since the piece was chosen.
    const lines = wanted.flatMap((line): SavedLine[] => {
      const product = this.pieceOf(line, before);
      const now = product && lineFor(product, line.size, line.quantity, shop.storefront.sizeGuide);
      const known = before?.lines.find(({ productId }) => productId === line.productId);
      const as = (some: OrderLine): SavedLine => ({ ...some, name: product ? productLabel(product) : (known?.name ?? ""), sku: product?.sku ?? known?.sku ?? "", pricePkr: product?.pricePkr ?? known?.pricePkr ?? 0 });
      if (!now) {
        notes.push(takenOut(as(line), language));
        return [];
      }
      if (now.quantity < line.quantity) notes.push(fewerPieces(as(now), language));
      return [as(now)];
    });
    if (!lines.length) return this.soldOut(before, asOne(notes));

    const deliveryFeePkr = deliveryFeeFor(itemsTotal(lines), shop);
    const total = orderTotal({ lines, deliveryFeePkr });
    const offered = offersCash(shop);
    const allowed = offersCashFor(total, shop);
    // Where the shop doesn't offer it, the team decides. What they have paid of it, the team has to look at as well.
    const cod = wantsCash && (!offered || allowed || paid);
    if (wantsCash && !cod) notes.push(cashOnlyUpTo(shop.codUpToPkr!, language));
    const asksYes = cod && offered && !paid;
    const keep = asOne(notes);
    const missing = this.missingFrom({ details, fingerprint: before?.details.address === details.address ? before?.fingerprint : null });
    // Once they have the accounts for these pieces, nobody looks for the size again.
    const looked = checked || paid || (before !== null && wasBilled(before) && sameLines(before.lines, lines));
    const held = shop.checkSizeFirst && !cod && !looked && lines.some(needsSizeCheck);
    const fingerprint = missing.length ? null : `${held ? HELD : asksYes ? ON_DELIVERY : ""}${orderFingerprint(lines, details, deliveryFeePkr)}`;
    // "Order confirm kar do", with the accounts in front of them.
    if (before && fingerprint && before.fingerprint === fingerprint && (!cod || asksYes) && !this.telling) {
      // They have read this very order, with this total.
      if (asksYes && agreed) return this.onDelivery(before, keep, true);
      const waits = asksYes ? confirmToSend(before.number, language) : held ? sizeCheckFirst(language, status) : paid ? askForProof(language) : waitingForPayment(language);
      return { messages: keep.length ? keep : [waits], keep, productIds: productsOf(before), outcome: "order_unchanged" };
    }
    const kept = await store.save(this.context.conversationId, { lines, details, deliveryFeePkr, cod }, before?.id ?? null);
    if (!kept) return this.takenMeanwhile(before!, "change");
    const saved = withLabels(kept, catalog, shop.storefront.sizeGuide);
    // The table hears of these once the reply has gone out, or with whatever becomes of the order next.
    const order: SavedOrder = { ...saved, fingerprint, internalNote: before ? withNoted(saved, before) || null : saved.internalNote };
    this.order = order;
    this.telling = fingerprint ? { id: order.id, fingerprint } : null;
    const productIds = productsOf(order);
    const wishes = wishesIn(details.note);
    const chestToo = taken && wishes.chest === undefined && !this.context.chestAsked && this.byChest(order.lines, order);
    const other = chest === undefined ? null : this.otherByChest(order, chest);
    const aboutChest = other ? [chestSaysOther(chest!, other.size, other.line, language)] : [];
    const stock = paid ? undefined : orderInStock(order.lines.length, language, this.context.checkedNow ?? false);

    if (missing.length) {
      const opens = !paid && (taken || !before);
      const text = opens ? orderOpening(order.lines, missing, language, { usesChatNumber: details.phone !== null && details.phone === this.chatNumber(), chestToo, colour: wishes.colour, cash: cod, offered: allowed, stock }) : stillMissing(order.number, missing, language);
      return { messages: [...keep, text, ...aboutChest], keep, productIds, outcome: before ? "order_details" : "order_opened" };
    }
    // The accounts stand above already, and nothing on them changes with it.
    if (onlyChest && before?.fingerprint && (asksYes ? awaitsYes(before) : !cod)) {
      return {
        messages: [...keep, [chestNoted(order.number, chest!, language), ...aboutChest, ...(asksYes ? [confirmToSend(order.number, language)] : [])].join("\n\n")],
        // The team is looking for the size right now.
        ...(held ? { alert: this.notice(order, { heading: `🛒 Order #${order.number}: they sent their chest measurement`, about: this.toCheck(order) }) } : {}),
        keep,
        productIds,
        outcome: "order_chest",
      };
    }

    const lastOnes = (cod && !asksYes) || paid ? [] : this.lastOnes(order).map((line) => lastOfIt(line, language, asksYes));
    const summary = orderSummary(order, language, [...lastOnes, ...aboutChest, ...(chestToo ? [chestWanted[language]] : [])], stock);
    // Who pays the courier has nothing to show first.
    if (paid && (!cod || hasProof(order))) return this.changedAfterPaying(before, order, [...keep, summary]);
    if (cod && !asksYes) return this.onDelivery(order, [...keep, summary]);
    // Once: later changes come with the payment.
    const first = !before?.fingerprint || this.announced;
    this.announced = first;
    if (asksYes) {
      return {
        messages: [...keep, summary, confirmCash(order, language)],
        ...(first
          ? {
              alert: this.notice(order, {
                heading: `🛒 New order #${order.number} with cash on delivery, not confirmed yet`,
                about: this.toCheck(order),
                next: 'The bot sent them the total and asked them to write "confirm". Nothing to do yet.',
                instead: "Please send them the total there, and ask them to confirm it.",
              }),
            }
          : {}),
        keep,
        productIds,
        outcome: "order_to_confirm",
      };
    }
    if (held) {
      return {
        messages: [...keep, summary, sizeCheckFirst(language, status)],
        alert: this.notice(order, {
          heading: `🛒 ${first ? "New" : "Changed"} order #${order.number}: please check the size first`,
          about: this.toCheck(order),
          next: "If you have it, press the button in the admin under Orders and the bot sends them your payment account. Otherwise please answer them in that chat.",
          reason: REASON.size(order.number),
          handoff: true,
        }),
        keep,
        productIds,
        outcome: "order_size_check",
      };
    }
    return {
      messages: [...keep, summary, this.whereToPay(order)],
      ...(first
        ? {
            alert: this.notice(order, {
              heading: `🛒 New order #${order.number}, waiting for payment`,
              about: this.toCheck(order),
              next: "The bot sent them your account and asked for a payment screenshot. Nothing to do yet.",
              instead: "Please send them the total and your account there.",
            }),
          }
        : {}),
      keep,
      productIds,
      outcome: "order_accounts",
    };
  }

  // The team gets an order that is paid at the door. `agreed`: the shop offers that, and they have confirmed the order;
  // otherwise the team says whether it works.
  private async onDelivery(before: SavedOrder, messages: string[], agreed = false): Promise<DeskReply> {
    const { language, status, store, conversationId } = this.context;
    const { order, unsaved } = await this.toTheTeam(this.noted(before, WANTS_CASH));
    const cameBack = (await this.safely("looking for parcels that came back", () => store.cameBack(order.details.phone, conversationId, order.id))) ?? [];
    return {
      messages: [...messages, agreed ? orderOnDelivery(order, language, status) : cashOnDelivery(order.number, language, status)],
      alert: this.notice(order, {
        heading: `🛒 Order #${order.number}: ${agreed ? "confirmed by the customer, cash on delivery" : "they want cash on delivery"}`,
        // "500 advance bhej dun, baqi cash on delivery?"
        about: [...(cameBack.length ? [`⚠️ ${cameBackLine(cameBack)} Better call them first.`] : []), ...this.toCheck(order), ...this.quoted(), ...paidSoFar(order), ...unsaved],
        next: `${agreed ? "If it's fine with you," : "If that works,"} confirm it in the admin under Orders and the bot tells them. Otherwise please answer them in that chat.`,
        reason: REASON.cod(order.number),
        handoff: true,
        quotes: this.quotesAll,
      }),
      keep: true,
      productIds: productsOf(order),
      outcome: "order_cod",
    };
  }

  // Nothing of it is left.
  private async soldOut(order: SavedOrder | null, notes: string[]): Promise<DeskReply> {
    const { language, status, store } = this.context;
    const reply = { keep: true as const, productIds: [], outcome: "order_sold_out" };
    if (order && claimedPaid(order)) {
      const { order: placed, unsaved } = await this.toTheTeam(order);
      return {
        ...reply,
        messages: [...notes, passedOn(order.number, "paid", language, status)],
        alert: this.notice(placed, {
          heading: `⚠️ Order #${order.number} is sold out, and they say they have paid`,
          about: [...this.quoted(), ...paidSoFar(order), ...unsaved],
          next: CHECK_AND_TELL,
          reason: REASON.claimed(order.number),
          handoff: true,
          quotes: this.quotesAll,
        }),
      };
    }
    if (order && !(await store.cancel(order.id, "Sold out before it was paid"))) return this.takenMeanwhile(order, "change");
    this.order = null;
    this.telling = null;
    if (!order || !wasBilled(order)) return { ...reply, messages: notes };
    return {
      ...reply,
      messages: [...notes, dontPay(order.number, language)],
      alert: this.notice(order, {
        heading: `❌ Order #${order.number} was cancelled: it has sold out`,
        next: "The bot told them not to pay for it.",
        instead: "They have your account: please tell them not to pay for it.",
        reason: REASON.cancelled(order.number),
      }),
    };
  }

  // They have paid, or say so, and only now told us where it goes, or want something else.
  private async changedAfterPaying(before: SavedOrder, order: SavedOrder, messages: string[]): Promise<DeskReply> {
    const { language, status } = this.context;
    const { number } = order;
    const [was, is] = [orderTotal(before), orderTotal(order)];
    const about = [...this.quoted(), ...paidSoFar(order), ...wantedCash(order), ...(was === is ? [] : [`⚠️ The total was ${formatPrice(was)}, now it is ${formatPrice(is)}.`]), ...this.toCheck(order)];
    const shared = { keep: true as const, productIds: productsOf(order) };
    if (hasProof(order)) {
      const { order: placed, unsaved } = await this.toTheTeam(order);
      return {
        ...shared,
        messages: [...messages, withTheTeam(number, language, status)],
        alert: this.notice(placed, { heading: `💰 Order #${number} is complete now, and they have paid`, about: [...about, ...unsaved], next: CHECK_ACCOUNT, reason: REASON.paid(number), handoff: true, quotes: this.quotesAll }),
        outcome: "order_paid",
      };
    }
    const unsaved = await this.keepNote(order);
    return {
      ...shared,
      messages: [...messages, was === is ? askForProof(language) : paidBefore(language)],
      alert: this.notice(order, { heading: `✏️ Order #${number} was changed, and they say they have paid`, about: [...about, ...unsaved], next: CHECK_AND_TELL, reason: REASON.claimed(number), handoff: true, quotes: this.quotesAll }),
      outcome: "order_claimed",
    };
  }

  // A piece ordered in another size than the size chart has for their chest.
  private otherByChest(order: SavedOrder, chest: number): { line: SavedLine; size: string } | null {
    const chart = parseSizeChart(this.context.shop.storefront.sizeGuide);
    const size = chart ? sizeForChest(chart, chest) : undefined;
    const line = size ? order.lines.find((one) => one.size !== null && this.pickerOf(one, order)?.measure === "chest" && letterSize(one.size) !== size) : undefined;
    return size && line ? { line, size } : null;
  }

  // What the team should look at before the parcel is packed.
  private toCheck(order: SavedOrder): string[] {
    const { chest, colour } = wishesIn(order.details.note);
    const other = chest === undefined ? null : this.otherByChest(order, chest);
    return [
      ...(other ? [`⚠️ By the size chart a ${chest} in chest is size ${other.size}, they ordered ${other.line.size}.`] : []),
      ...(colour ? [`⚠️ They want it in ${colour}. No colour is recorded for it, please check.`] : []),
      ...(order.details.address && !isWhole(order.details.address) ? ["⚠️ The address looks incomplete. Please ask them for the rest."] : []),
    ];
  }

  private whereToPay(order: SavedOrder): string {
    const { language, shop, status } = this.context;
    // Once the team has it, or they have paid, there is nothing left to choose.
    const orCash = order.status === "draft" && !claimedPaid(order) && offersCashFor(orderTotal(order), shop);
    return whereToPay(order, shop.paymentAccounts, language, status, orCash);
  }

  // ---- A payment. The team hears of every one: of a screenshot, of a file nobody here can open, and of words alone.

  private async payment(text: string, picture: (() => Promise<Picture | null>) | null, unopened?: Unopened, only = false): Promise<DeskReply | null> {
    const { language, now, replies = [] } = this.context;
    const came = picture !== null || unopened !== undefined;
    const asked = (replies[0] ?? []).some(asksForPayment);
    const says = saysPaid(text) || (asked && saysDone(text) && !onlyDone(text));
    const shows = showsPayment(text);
    const payable = came || says || shows ? this.payable(says || shows || asked) : [];
    if (!payable.length) return null;
    const look = picture && (await this.look(picture));
    const proof = look?.isProof ? look : null;
    const before = payable.find((order) => proof !== null && orderTotal(order) === proof.amountPkr) ?? payable[0]!;
    if (proof?.state === "failed") return this.failed(before, proof, says);
    // When nobody could look, only one who was just sent the accounts sends a payment.
    const unseen = came && !look && (says || asked || (before === this.order && (wasBilled(before) || this.ownerSince)));
    const shown = proof !== null || shows || unseen;
    if (!shown && (!says || hasProof(before))) {
      // A piece they like, most likely. Or words about a payment that the team has: they want to hear what becomes of it.
      const waits = says && !came && !only && !this.order && before === this.followed ? this.waitsFor() : null;
      const besides = withoutPaid(this.clean(text));
      return waits ? { messages: [waits], productIds: productsOf(before), outcome: "order_unchanged", ...(asksBesides(besides) || wantsSomething(besides) ? { rest: besides } : {}) } : null;
    }

    const kind: ProofKind = !proof && !unseen ? "details" : unopened === "document" ? "file" : "screenshot";
    const first = !hasProof(before);
    const told = claimedPaid(before);
    const again = told || hasFailed(before) || lacksScreenshot(text);
    const doubts = (shown && (await this.safely("checking a payment", () => this.doubts(before, proof, kind === "details" ? referenceIn(text) : (proof?.reference ?? null))))) || [];
    const order = this.noted(before, shown ? proofLine(proof, kind, text, now) : saysPaidLine(text), ...doubts.map((doubt) => doubtLine(doubt, now)));
    // The rest of the message may be about the order as well: where it goes, another size, "cancel kar dein". Words under
    // a picture are about the picture, unless we wait for their address.
    const left = only ? "" : withoutPaid(this.clean(text));
    const listens = left !== "" && (!came || (order === this.order && this.missingFrom(order).length > 0 && holdsDetails(left)));
    const said = listens ? await this.safely("reading the words with a payment", () => this.listenTo(left)) : null;
    if (said && SETTLED.test(said.outcome)) return { ...said, messages: [...(shown ? [thanksForProof(language, kind)] : []), ...said.messages], keep: true };
    const rest = said ? said.rest : !came && (asksBesides(left) || wantsSomething(left)) ? left : undefined;
    const more = said && /^order_(?:details|size_gone)$/.test(said.outcome) ? said.messages : [];
    const current = order.status === "draft" && this.order ? this.order : order;
    const reply = shown ? await this.received(current, { proof, kind, unopened, first, more }) : await this.claim(current, again, told, more);
    return { ...reply, ...(rest ? { rest } : {}), ...(said?.told ? { told: said.told } : {}) };
  }

  // What the team should know before it believes the screenshot. Without the database nobody knows of other orders.
  private async doubts(order: SavedOrder, proof: Proof | null, reference: string | null): Promise<string[]> {
    const { now, shop, store } = this.context;
    const usedFor = reference && codeKey(reference).length >= SHORTEST_ID ? await this.safely("looking for the same payment", () => store.paidWith(reference, order.id)) : null;
    return doubtsAbout(proof, { reference, accounts: shop.paymentAccounts, madeAt: order.createdAt, now, usedFor: usedFor ?? [] });
  }

  // Others who have the accounts for the last piece that this customer has just paid for: they'd pay for nothing.
  private async othersPaying(order: SavedOrder): Promise<string[]> {
    const last = onlyRepeats(order) ? [] : this.lastOnes(order);
    const others = last.length ? await this.safely("looking for others who are about to pay", () => this.context.store.aboutToPay(last, order.id)) : null;
    return others?.length ? [`⚠️ That was the last of ${last.map(({ name, size }) => `${name}${size ? `, size ${size}` : ""}`).join(" and ")}, and ${ordersNamed(others)} ${others.length > 1 ? "have" : "has"} your account numbers for it. Please tell them in their chat not to pay.`] : [];
  }

  // The orders a payment may be for, the likeliest first: the open one, then those they got the accounts for, also when
  // they were cancelled since. What they ordered before the last one they paid is settled. `expected`: they speak of a
  // payment, or we just asked for it. Otherwise a picture of someone who has no account to pay to is of a garment.
  private payable(expected: boolean): SavedOrder[] {
    const { order } = this;
    const before = [this.stale, ...this.earlier].filter((some) => some !== null);
    const billed = before.filter((some) => wasBilled(some) || some.placedAt !== null);
    const paid = before.findIndex(hasProof);
    const unpaid = (paid < 0 ? before : before.slice(0, paid)).filter((some) => billed.includes(some) && this.within(some, BILLED_FOR_MS));
    const complete = order !== null && !this.missingFrom(order).length;
    const early = expected || this.ownerSince || billed.length > 0 ? order : null;
    const last = this.lastWithin(expected ? ASKED_FOR_MS : PLACED_FOR_MS);
    return [complete ? order : null, ...unpaid.filter((some) => this.within(some, PLACED_FOR_MS)), early, ...unpaid, last].filter((some) => some !== null);
  }

  // The order they want their money back for.
  private paidOne(): SavedOrder | null {
    const all = [this.order, this.stale, ...this.earlier].filter((some) => some !== null).filter((some) => this.within(some, BILLED_FOR_MS));
    return all.find(claimedPaid) ?? all.find((some) => wasBilled(some) || some.placedAt !== null) ?? null;
  }

  // They have shown a payment: the team gets the order with it, whatever else goes wrong here. `more`: what the bot says
  // to the rest of the message.
  private async received(order: SavedOrder, { proof, kind, unopened, first, more }: { proof: Proof | null; kind: ProofKind; unopened?: Unopened; first: boolean; more: string[] }): Promise<DeskReply> {
    const { language, status } = this.context;
    const { number } = order;
    const draft = order.status === "draft";
    const old = draft ? order === this.stale : order !== this.placed || !["placed", "confirmed"].includes(order.status);
    const missing = draft && !old ? this.missingFrom(order) : [];
    const unsaved = draft && !missing.length ? (await this.toTheTeam(order)).unsaved : await this.keepNote(order);
    const others = old ? [] : await this.othersPaying(order);
    const answer = old ? proofForPast(number, language, kind) : first ? proofReceived(number, language, status, kind) : anotherProof(number, language);
    return {
      messages: missing.length ? [thanksForProof(language, kind), ...(more.length ? more : [stillMissing(number, missing, language)])] : [answer],
      alert: this.notice(order, {
        heading: `💰 ${first ? "Payment" : "Another payment"} proof for order ${named(order)}`,
        about: [
          ...(old && !this.within(order, PLACED_FOR_MS) ? [`⚠️ The order is from ${DAY.format(new Date(order.placedAt ?? order.updatedAt))}.`] : []),
          ...this.whatItSays(order, proof, kind, unopened),
          ...others,
          ...wantedCash(order),
          ...this.quoted(),
          ...stillAsked(missing),
          ...this.toCheck(order),
          ...unsaved,
        ],
        next: order.status === "cancelled" ? CHECK_AND_TELL : missing.length ? "Please check your account. The bot asked them for the rest." : CHECK_ACCOUNT,
        instead: missing.length ? "Please check your account and ask them for the rest." : undefined,
        reason: REASON.paid(number),
        handoff: true,
        quotes: this.quotesAll,
      }),
      keep: true,
      productIds: productsOf(order),
      outcome: first ? "order_paid" : "order_paid_again",
    };
  }

  // They wrote that they have paid. Once, the bot asks them for the screenshot; `again`, or where there is none, the team
  // gets the order on their word. `told`: the team has heard it before.
  private async claim(order: SavedOrder, again: boolean, told: boolean, more: string[] = []): Promise<DeskReply> {
    const { language, status } = this.context;
    const { number } = order;
    const draft = order.status === "draft";
    const missing = draft && order !== this.stale ? this.missingFrom(order) : [];
    const handed = again && draft && !missing.length;
    const quiet = told && !handed && this.within(order, TELL_AGAIN_AFTER_MS);
    const unsaved = handed ? (await this.toTheTeam(order)).unsaved : quiet ? [] : await this.keepNote(order);
    const asks = more.length || !missing.length ? more : [stillMissing(number, missing, language)];
    return {
      messages: [again ? passedOn(number, "paid", language, status) : askForProof(language), ...asks],
      ...(quiet
        ? {}
        : {
            alert: this.notice(order, {
              heading: `💰 Order ${named(order)}: they say they have paid`,
              about: [...this.quoted(), ...(hasFailed(order) ? ["Their last screenshot showed a failed payment."] : []), ...wantedCash(order), ...stillAsked(missing), ...this.toCheck(order), ...unsaved],
              next: again ? "Please check your account, then write in the admin under Orders how much has arrived, or answer them in that chat." : "The bot asked them for a screenshot. If none comes, please check your account.",
              instead: "Please check your account and answer them there.",
              reason: REASON.claimed(number),
              handoff: true,
              quotes: this.quotesAll,
            }),
          }),
      keep: true,
      productIds: productsOf(order),
      outcome: "order_claimed",
    };
  }

  // Their own screenshot shows that the payment didn't go through.
  private async failed(before: SavedOrder, proof: Proof, says: boolean): Promise<DeskReply> {
    const { language, now } = this.context;
    const { number } = before;
    const first = !hasFailed(before);
    const order = this.noted(before, failedLine(proof, now), ...(says ? [saysPaidLine(this.words)] : []));
    const unsaved = await this.keepNote(order);
    return {
      messages: [proofFailed(language)],
      ...(first || says
        ? {
            alert: this.notice(order, {
              heading: `⚠️ Order ${named(order)}: their payment didn't go through`,
              about: [`The screenshot says: ${describeProof(proof)}.`, ...this.quoted(), ...unsaved],
              next: "The bot asked them to check it in their app, and to send the screenshot once it has worked.",
              instead: "Please ask them to check it in their app.",
              reason: says ? REASON.claimed(number) : "",
              handoff: says,
              quotes: this.quotesAll,
            }),
          }
        : {}),
      keep: true,
      productIds: productsOf(order),
      outcome: "order_payment_failed",
    };
  }

  // Null when nobody could look at it.
  private async look(picture: () => Promise<Picture | null>): Promise<Proof | null> {
    const model = this.model();
    if (!model) return null;
    try {
      const image = await picture();
      return image && (await readProof({ image, model, now: this.context.now }));
    } catch (error) {
      console.error("Nobody could look at the payment screenshot", { conversationId: this.context.conversationId, error });
      return null;
    }
  }

  // What the owner should look at before the parcel goes out.
  private whatItSays(order: SavedOrder, proof: Proof | null, kind: ProofKind, unopened?: Unopened): string[] {
    const total = orderTotal(order);
    const amount = proof?.amountPkr ?? null;
    // Who pays the courier may send any part of it before.
    const differs = !order.cod && amount !== null && (order.deliveryFeePkr === null ? amount < total : amount !== total);
    const gone = this.shortOf(order).map(({ line }) => {
      const product = this.context.catalog.get(line.productId);
      const ahead = product ? aheadOf(product, line, order.id) : [];
      return `⚠️ ${line.name}${line.size ? `, size ${line.size}` : ""} ${ahead.length ? `is taken: ${ordersNamed(ahead)} came first` : "is no longer in stock by our records"}.`;
    });
    const where = unopened ? "It is only in the chat on the bot's phone." : "The picture is in the chat on the bot's phone, or in the admin under Orders.";
    return [
      kind === "details" ? "They wrote its details, there is no screenshot." : proof ? `The screenshot says: ${describeProof(proof) || "nothing the bot could read"}.` : `${NOT_SEEN[unopened ?? "picture"]} Please check that it is a payment.`,
      ...(differs ? [`⚠️ It says ${formatPrice(amount)}, the order is ${formatPrice(total)}.`] : []),
      ...(proof?.state === "pending" ? ["⚠️ It says the payment is still pending."] : []),
      ...doubtsIn(order).map((doubt) => `⚠️ ${doubt}`),
      ...gone,
      ...(kind === "details" ? [] : [where]),
    ];
  }
}

const NOT_SEEN: Record<Unopened | "picture", string> = {
  picture: "The bot couldn't look at the picture.",
  photo: "Their picture didn't open here.",
  document: "They sent a file, such as a PDF, which the bot can't open.",
};

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "long" });
const named = ({ number, status }: Pick<SavedOrder, "number" | "status">): string => `#${number}${status === "cancelled" ? ", which was cancelled" : ""}`;

// What is left to answer may be about the chest they named: "chest 42 hai, kaunsa size theek rahega?"
const withTheirChest = (chest: number | undefined, rest: string): string => [chest !== undefined && `chest ${chest} in`, rest].filter(Boolean).join(", ");

const MAX_QUOTE = 500;
// A transaction ID shorter than this may stand on two payments by chance, or was cut off.
const SHORTEST_ID = 6;
const CHECK_ACCOUNT = "Please check your account, then write in the admin under Orders how much has arrived: the bot tells them, and sends them the tracking ID once you type it in there.";
const CHECK_AND_TELL = "Please check your account, and tell them in that chat what happens now.";
const STEPS_BACK = "The bot keeps helping until you reply in that chat; once you reply it steps back. Resume it from the admin when done.";
const UNSENT = "You have taken over that chat, so the bot sent them nothing.";
const RESUME = "Resume the bot from the admin when done.";
const UNSAVED = "⚠️ The order couldn't be saved. Please note it down.";
const stillAsked = (missing: readonly Missing[]): string[] => (missing.length ? [`⚠️ Still missing: their ${missing.join(", ")}.`] : []);

const paymentOf = ({ cod }: Pick<SavedOrder, "cod">) => (cod ? "cod" : "bank_transfer");
const wantedCash = ({ cod }: Pick<SavedOrder, "cod">): string[] => (cod ? ["They had asked for cash on delivery."] : []);
const productsOf = (order: Pick<SavedOrder, "lines">): string[] => [...new Set(order.lines.map(({ productId }) => productId))].filter(Boolean);

// The names customers see, with the colour when the name doesn't say it, and what each size measures.
function withLabels(order: SavedOrder, catalog: ReadonlyMap<string, CatalogItem>, guide: string): SavedOrder {
  const lines = order.lines.map((line): SavedLine => {
    const product = catalog.get(line.productId);
    return product ? { ...line, name: productLabel(product), fits: fitsOf(forOrder(product, order.id), line.size, guide) } : line;
  });
  return { ...order, lines };
}
