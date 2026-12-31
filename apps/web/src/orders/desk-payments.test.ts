import { describe, expect, it, vi } from "vitest";
import { GUIDE, hoodie, plainHoodie } from "../agent/test-chat";
import { holdsPieces } from "./holds";
import { HELD, isHeld, lineFor } from "./order";
import { ACCOUNTS, cap, DETAILS, M, NOW, OPEN, picture, reading, seen, setup, waiting, type Options } from "./test-desk";
import type { MemoryOrderStore } from "./test-store";
import { askForProof, sizeFound, whereToPay } from "./texts";

// Every payment reaches the team: a screenshot, a file, the details of one, or words alone, for an order that is open,
// left lying, cancelled or sold out, and also where the customer gets no answer from the bot.

const HOUR = 60 * 60_000;
const later = (ms: number) => new Date(NOW.getTime() + ms);
const soldOut = { ...hoodie, variants: hoodie.variants.map((variant) => ({ ...variant, stockQty: 0 })) };
const askedForIt = [["*Payment ke liye account:*\nTest\n\n*Rs 2,750* bhej kar payment ka screenshot isi chat mein bhej dein."]];
const at = (store: MemoryOrderStore, options: Options = {}) => setup({ ...options, store }).desk();

describe("a payment in words", () => {
  it("reaches the team at once, while the customer is asked for the screenshot", async () => {
    const { store } = await waiting();
    const said = await (await at(store)).hear("payment kar di hai");
    expect(said).toMatchObject({ messages: [askForProof("roman_ur")], outcome: "order_claimed", alert: { handoff: true, reason: "Says they paid for order #1001", quotes: true } });
    expect(said!.alert!.text).toContain("💰 Order #1001: they say they have paid");
    expect(said!.alert!.text).toContain('They wrote: "payment kar di hai"\nThe bot asked them for a screenshot. If none comes, please check your account.');
    expect(store.orders[0]).toMatchObject({ status: "draft", internalNote: "Says they paid: payment kar di hai" });

    // No screenshot comes: the team gets the order on their word.
    const again = await (await at(store)).hear("screenshot nahi aa raha, payment kar di hai");
    expect(again!.messages[0]).toContain("team ko bata diya hai ke aap order #1001 ki payment kar chuke hain");
    expect(again!.alert!.text).toContain("Please check your account, then write in the admin under Orders how much has arrived, or answer them in that chat.");
    expect(store.orders[0]!.status).toBe("placed");
    // And that is enough, until nobody has answered them for hours.
    const third = await (await at(store)).hear("bhai payment kar di hai");
    expect(third!.messages[0]).toContain("team ko bata diya hai");
    expect(third!.alert).toBeUndefined();
    expect((await (await at(store, { now: later(4 * HOUR) })).hear("payment kar di hai"))!.alert).toMatchObject({ handoff: true });
  });

  it("is understood from 'kar di hai' right below our request, and nowhere else", async () => {
    const { store } = await waiting();
    expect(await (await at(store)).hear("kar di hai")).toBeNull();
    expect((await (await at(store, { replies: askedForIt })).hear("kar di hai"))!.outcome).toBe("order_claimed");
    const other = await waiting();
    // "Done" may only be a yes.
    expect((await (await at(other.store, { replies: askedForIt })).hear("done"))!.messages).toEqual([askForProof("roman_ur")]);
    expect(other.store.orders[0]!.internalNote).toBeNull();
  });

  it("counts as a screenshot when it holds the payment's number", async () => {
    const { store } = await waiting();
    const paid = await (await at(store)).hear("payment kar di hai, TID 12345678901");
    expect(paid!.messages[0]).toContain("Payment ki details mil gayi hain, shukriya! 🙏 Order #1001 ab team ke paas hai.");
    expect(paid!.alert!.text).toContain('They wrote its details, there is no screenshot.\nThey wrote: "payment kar di hai, TID 12345678901"');
    expect(store.orders[0]).toMatchObject({ status: "placed", internalNote: 'Payment proof, 2026-09-28 21:00: in their words, ref 12345678901 ("payment kar di hai, TID 12345678901")' });
    // Said once more, they hear what becomes of it.
    const again = await (await at(store)).hear("payment kar di hai, delivery kab tak hogi?");
    expect(again).toMatchObject({ outcome: "order_unchanged", rest: "delivery kab tak hogi?" });
    expect(again!.messages[0]).toContain("Order #1001 team ke paas hai.");
    expect(again!.alert).toBeUndefined();
  });

  it("is read by the AI where the rules don't see it", async () => {
    const { store } = await waiting();
    const said = await (await at(store, { answers: [reading({ wants: "paid" })] })).hear("2750 aap ke hawale kar diye");
    expect(said).toMatchObject({ outcome: "order_claimed", alert: { handoff: true } });
    // "Kar dun ga" is no payment, whatever the AI says.
    const other = await waiting();
    const not = await (await at(other.store, { answers: [reading({ wants: "paid" })] })).hear("payment abhi thori der mein kar dun ga");
    expect(not).toMatchObject({ outcome: "order_waits_for_payment" });
    expect(other.store.orders[0]!.internalNote).toBeNull();
  });

  it("goes with whatever else the message says about the order", async () => {
    const moved = await waiting();
    const both = await (await at(moved.store)).hear("payment kar di hai, address: House 7, Street 2, Gulberg, Lahore");
    expect(both!.messages[0]).toContain("House 7");
    // The same total: only the screenshot is missing, and the accounts don't go out again.
    expect(both!.messages.at(-1)).toBe(askForProof("roman_ur"));
    expect(both!.messages.join()).not.toContain(ACCOUNTS);
    expect(both!.alert).toMatchObject({ handoff: true, reason: "Says they paid for order #1001" });

    const more = await waiting();
    const two = await (await at(more.store)).hear("payment kar di hai, 2 piece kar dein");
    expect(two!.messages[0]).toContain("*Total: Rs 5,250*");
    expect(two!.messages.at(-1)).toContain("poori raqam dobara na bhejein");
    expect(two!.alert!.text).toContain("⚠️ The total was Rs 2,750, now it is Rs 5,250.");

    // What only the bot's other rules can answer stays for them.
    const asks = await waiting();
    expect((await (await at(asks.store)).hear("payment kar di hai, delivery kab tak hogi?"))!.rest).toBe("delivery kab tak hogi?");
  });

  it("isn't asked to be paid again, nor in cash", async () => {
    const { store } = await waiting();
    await (await at(store)).hear("payment kar di hai");
    expect((await at(store)).reminder()).toBeNull();
    expect((await at(store)).waitsFor()).toBe(askForProof("roman_ur"));
    expect((await at(store)).about()).toContain("they say they have paid. The team checks that");
    const cash = await (await at(store)).hear("cash on delivery kar dein");
    expect(cash?.alert).toBeUndefined();
    expect(store.orders[0]).toMatchObject({ status: "draft", cod: false });
  });

  it("before the address: the team hears of it, and the bot asks for the rest", async () => {
    const { store, desk } = setup();
    await (await desk()).take([M]);
    const early = await (await at(store)).hear("payment kar di hai");
    expect(early!.messages[1]).toContain("• Mukammal address");
    expect(early!.alert!.text).toContain("⚠️ Still missing: their name, address, city.");
    const now = await (await at(store)).hear(DETAILS);
    expect(now).toMatchObject({ outcome: "order_claimed" });
    expect(now!.messages.at(-1)).toBe(askForProof("roman_ur"));
  });
});

describe("cancelling after a payment", () => {
  it("is the team's to decide: the order stays, with the payment and their wish in it", async () => {
    const { store } = await waiting();
    await (await at(store)).hear("payment kar di hai");
    const off = await (await at(store)).hear("order cancel kar dein");
    expect(off).toMatchObject({ outcome: "order_cancel_asked", alert: { handoff: true, reason: "Wants to cancel order #1001" } });
    expect(off!.alert!.text).toContain("They say they have paid for it.");
    expect(store.orders[0]).toMatchObject({ status: "placed", internalNote: "Says they paid: payment kar di hai\nWants to cancel: order cancel kar dein" });
  });

  it("also when both stand in one message, or they only ask for the money", async () => {
    const { store } = await waiting();
    const both = await (await at(store)).hear("payment kar di thi, ab order cancel kar dein aur paise wapas bhej dein");
    expect(both!.messages[0]).toContain("cancel karke paise wapas lena chahte hain");
    expect(both!.alert!.text).toContain("❌ Order #1001: they want to cancel it and get their money back");
    const other = await waiting();
    const money = await (await at(other.store)).hear("mere paise wapas kar dein");
    expect(money).toMatchObject({ outcome: "order_refund_asked", alert: { reason: "Wants money back for order #1001" } });
    expect(other.store.orders[0]!.status).toBe("placed");
  });

  it("without a payment cancels it, and tells the team only when it knew of the order", async () => {
    const { store } = await waiting();
    const off = await (await at(store)).hear("order cancel kar dein");
    expect(off).toMatchObject({ outcome: "order_cancelled", alert: { handoff: false } });
    expect(store.orders[0]!.status).toBe("cancelled");
    const early = setup();
    await (await early.desk()).take([M]);
    expect((await (await early.desk()).hear("order cancel kar dein"))!.alert).toBeUndefined();
  });
});

describe("a payment for an order that isn't open any more", () => {
  it("goes to the team with the order it was for: cancelled, or left lying", async () => {
    const { store } = await waiting();
    await (await at(store)).hear("order cancel kar dein");
    const paid = await (await at(store, { answers: [seen({})] })).hear("", picture);
    expect(paid!.messages[0]).toContain("Order #1001 ke saath team ko bhej diya hai. Wo check karke isi chat mein aap ko jawab degi.");
    expect(paid!.alert!.text).toContain("💰 Payment proof for order #1001, which was cancelled");
    expect(paid!.alert!.text).toContain("Please check your account, and tell them in that chat what happens now.");
    expect(paid!.alert!.text).not.toContain("The order is from");

    const old = await waiting();
    const late = await (await at(old.store, { now: later(9 * 24 * HOUR), answers: [seen({})] })).hear("", picture);
    expect(late!.alert!.text).toContain("⚠️ The order is from 28 September.");
    expect(old.store.orders[0]!.status).toBe("placed");
  });

  it("is told apart by the amount", async () => {
    const { store } = await waiting();
    await (await at(store)).hear("order cancel kar dein");
    await (await at(store)).take([M, lineFor(cap, null, 1, GUIDE)!]);
    expect(store.orders.map(({ number, status }) => [number, status])).toEqual([[1001, "cancelled"], [1002, "draft"]]);
    const paid = await (await at(store, { answers: [seen({ amount: 2_750 })] })).hear("", picture);
    expect(paid!.alert!.text).toContain("Payment proof for order #1001, which was cancelled");
    const other = await (await at(store, { answers: [seen({ amount: 5_250 })] })).hear("", picture);
    expect(other!.alert!.text).toContain("Payment proof for order #1002");
    expect(store.orders[1]!.status).toBe("placed");
  });

  it("goes on with one left lying when they ask for the account, at today's price", async () => {
    const piece = { ...hoodie };
    const catalog = [piece];
    const { store } = await waiting({ catalog });
    const now = later(9 * 24 * HOUR);
    piece.pricePkr = 2_900;
    const back = await (await at(store, { now, catalog })).hear("account number bhej dein");
    expect(back!.messages[0]).toContain("*Total: Rs 3,150*");
    expect(back!.messages[1]).toContain(ACCOUNTS);
    expect(back!.alert!.text).toContain("🛒 New order #1001, waiting for payment");
    // Not when they are looking at something else.
    const other = await waiting();
    expect(await (await at(other.store, { now, shownLast: [plainHoodie.id] })).hear("account number?")).toBeNull();
  });

  it("keeps one they say they have paid when they order anew", async () => {
    const { store } = await waiting();
    await (await at(store)).hear("payment kar di hai");
    await (await at(store, { now: later(9 * 24 * HOUR) })).take([M]);
    expect(store.orders.map(({ status }) => status)).toEqual(["placed", "draft"]);
  });
});

describe("a piece that sold out while they were paying", () => {
  it("is noticed before anyone is told to pay, by whatever they write", async () => {
    for (const text of ["ok", "account number dobara bhej dein", "phone 0321 7654321 likh dein"]) {
      const { store } = await waiting();
      const gone = await (await at(store, { catalog: [soldOut] })).hear(text);
      expect(gone, text).toMatchObject({ outcome: "order_sold_out", alert: { handoff: false } });
      expect(gone!.messages.join("\n")).toContain("Order #1001 ki payment ab na karein.");
      expect(gone!.alert!.unsent).toContain("They have your account: please tell them not to pay for it.");
      expect(store.orders[0]!.status).toBe("cancelled");
      // Who had paid already writes that, and the team looks into it.
      const paid = await (await at(store, { catalog: [soldOut] })).hear("payment kar chuka hun");
      expect(paid!.alert!.text).toContain("💰 Order #1001, which was cancelled: they say they have paid");
    }
  });

  it("goes to the team when they say they have paid", async () => {
    const { store } = await waiting();
    await (await at(store)).hear("payment kar di hai");
    const gone = await (await at(store, { catalog: [soldOut] })).hear("phone 0321 7654321 likh dein");
    expect(gone!.alert).toMatchObject({ handoff: true });
    expect(gone!.alert!.text).toContain("⚠️ Order #1001 is sold out, and they say they have paid");
    expect(store.orders[0]!.status).toBe("placed");
  });
});

describe("a screenshot", () => {
  it("that shows a failed payment doesn't end it when the money left their account", async () => {
    const { store } = await waiting();
    await (await at(store, { answers: [seen({ state: "failed" })] })).hear("", picture);
    const cut = await (await at(store)).hear("paise account se cut gaye hain");
    expect(cut!.messages[0]).toContain("team ko bata diya hai ke aap order #1001 ki payment kar chuke hain");
    expect(cut!.alert!.text).toContain("Their last screenshot showed a failed payment.");
    expect(store.orders[0]!.status).toBe("placed");
  });

  it("before the address keeps the order open for it, then hands it over as paid", async () => {
    const { store, desk } = setup();
    await (await desk()).take([M]);
    const early = await (await at(store, { answers: [seen({})], ownerWrote: async () => true })).hear("", picture);
    expect(early!.messages).toEqual([expect.stringContaining("Payment ka screenshot mil gaya"), expect.stringContaining("• Mukammal address")]);
    expect(early!.alert!.text).toContain("⚠️ Still missing: their name, address, city.\nPlease check your account. The bot asked them for the rest.");
    expect(store.orders[0]!.status).toBe("draft");
    const now = await (await at(store)).hear(DETAILS);
    expect(now).toMatchObject({ outcome: "order_paid", alert: { handoff: true, reason: "Payment proof for order #1001" } });
    expect(now!.alert!.text).toContain("💰 Order #1001 is complete now, and they have paid");
    expect(now!.messages.at(-1)).toContain("Order #1001 team ke paas hai.");
    expect(store.orders[0]!.status).toBe("placed");
  });

  it("takes the address in the words below it", async () => {
    const { store, desk } = setup();
    await (await desk()).take([M]);
    const all = await (await at(store, { answers: [seen({})] })).hear(`payment kar di hai\n${DETAILS}`, picture);
    expect(all).toMatchObject({ outcome: "order_paid", seen: true });
    expect(all!.messages[0]).toContain("Payment ka screenshot mil gaya");
    expect(store.orders[0]).toMatchObject({ status: "placed", details: { name: "Ali Raza" } });
  });
});

describe("a payment for an order they pay the courier for", () => {
  const HAD_ASKED = "They had asked for cash on delivery.";
  const withCourier = async () => {
    const { store, desk } = setup();
    await (await desk()).take([M]);
    await (await desk()).hear("cash on delivery chahiye");
    await (await desk()).hear(DETAILS);
    return store;
  };

  it("leaves it so, and tells the team both", async () => {
    for (const status of ["placed", "confirmed", "packed"] as const) {
      const store = await withCourier();
      if (status !== "placed") store.move("order-1001", status);
      const paid = await (await at(store, { answers: [seen({ amount: 500 })] })).hear("", picture);
      expect(paid!.alert, status).toMatchObject({ handoff: true, reason: "Payment proof for order #1001" });
      expect(paid!.alert!.text).toContain("The screenshot says: Rs 500, completed");
      expect(paid!.alert!.text).toContain(HAD_ASKED);
      // A part ahead and the rest to the courier is no mistake.
      expect(paid!.alert!.text).not.toContain("⚠️");
      expect(paid!.messages.join("\n")).not.toMatch(/Rs 500|poori payment/);
      expect(store.orders[0]).toMatchObject({ status, cod: true });
    }
  });

  it("also while the address is missing", async () => {
    const { store, desk } = setup();
    await (await desk()).take([M]);
    await (await desk()).hear("cash on delivery chahiye");
    const paid = await (await at(store, { answers: [seen({ amount: 500 })] })).hear("500 advance bhej diye hain", picture);
    expect(paid!.alert!.text).toContain(HAD_ASKED);
    const whole = await (await at(store)).hear(DETAILS);
    expect(whole!.alert!.text).toContain("💰 Order #1001 is complete now, and they have paid");
    expect(whole!.alert!.text).toContain(HAD_ASKED);
    expect(store.orders[0]).toMatchObject({ status: "placed", cod: true });
  });

  it("is looked into when they only say so", async () => {
    for (const status of ["placed", "confirmed"] as const) {
      const store = await withCourier();
      if (status !== "placed") store.move("order-1001", status);
      const said = await (await at(store)).hear("500 advance bhej diye hain");
      expect(said!.alert, status).toMatchObject({ handoff: true, reason: "Says they paid for order #1001" });
      expect(said!.alert!.text).toContain(HAD_ASKED);
      expect(store.orders[0]).toMatchObject({ status, cod: true, internalNote: expect.stringContaining("Says they paid: 500 advance bhej diye hain") });
    }
  });

  it("is not asked for again once a part has come", async () => {
    const store = await withCourier();
    store.move("order-1001", "confirmed");
    store.orders[0]!.internalNote += "\nPayment received, 2026-09-28 21:00: Rs 500";
    const asked = await (await at(store)).hear("account number bhej dein");
    expect(asked!.messages.join("\n")).not.toContain(ACCOUNTS);
    expect(asked!.alert).toMatchObject({ handoff: true });
    expect((await at(store)).waitsFor()).not.toContain(ACCOUNTS);
    expect((await at(store)).about()).toContain("a part of their payment, and they pay the courier the rest");
  });
});

describe("where the customer gets no answer", () => {
  it("only a payment counts, and the alert says so", async () => {
    const { store } = await waiting();
    const paused = await at(store, { answers: [seen({})], ownerWrote: async () => true });
    for (const text of ["order cancel kar dein", "L kar dein", "ok", DETAILS]) expect(await paused.hearPayment(text)).toBeNull();
    const paid = await paused.hearPayment("", picture);
    expect(paid!.alert!.unsent).toContain("You have taken over that chat, so the bot sent them nothing. Please check your account, then write in the admin under Orders how much has arrived");
    expect(paid!.alert!.unsent).toContain("Resume the bot from the admin when done.");
    expect(paid!.alert!.unsent).not.toContain("The bot keeps helping");
    expect(store.orders[0]!.status).toBe("placed");
  });

  it("words count as well", async () => {
    const { store } = await waiting();
    const said = await (await at(store, { ownerWrote: async () => true })).hearPayment("payment kar di hai, address House 7 kar dein");
    expect(said!.alert!.unsent).toContain('They wrote: "payment kar di hai, address House 7 kar dein"');
    expect(said!.alert!.unsent).toContain("Please check your account and answer them there.");
    expect(store.orders[0]!.details.address).toBe("House 5, Street 2, Gulberg, Lahore");
  });
});

describe("a total that never reached them", () => {
  it("goes out with the next message", async () => {
    const { store, silent } = setup();
    await (await silent()).take([M]);
    const lost = await (await silent()).hear(DETAILS);
    expect(lost!.messages[1]).toContain(ACCOUNTS);
    expect(store.orders[0]!.fingerprint).toBeNull();
    const question = await (await silent()).hear("delivery kab tak hogi?");
    expect(question!.rest).toBe("delivery kab tak hogi?");
    expect(question!.messages[1]).toContain(ACCOUNTS);
    const told = await (await at(store)).hear("ok");
    expect(told!.messages[1]).toContain(ACCOUNTS);
    expect(store.orders[0]!.fingerprint).not.toBeNull();
    // Then "ok" is only an ok.
    expect((await (await at(store)).hear("ok"))!.messages).toHaveLength(1);
  });

  it("also when WhatsApp says that the message with the account failed", async () => {
    const { store } = await waiting();
    const again = await (await at(store, { accountsFailed: true })).hear("hello?");
    expect(again!.messages[1]).toBe(whereToPay(store.orders[0]!, ACCOUNTS, "roman_ur", { open: true, nowLabel: "", hoursLabel: "11am to 10pm", nextOpenLabel: null }));
  });

  it("is left to the owner once they have written in the chat", async () => {
    const { store, silent } = setup();
    await (await silent()).take([M]);
    await (await silent()).hear(DETAILS);
    const theirs = () => at(store, { ownerWrote: async () => true });
    expect(await (await theirs()).hear("ok")).toBeNull();
    expect((await theirs()).reminder()).toBeNull();
    expect((await theirs()).waitsFor()).toBeNull();
    expect((await theirs()).teamWrote).toBe(true);
    // They ask the bot for the account all the same.
    expect((await (await theirs()).hear("account number?"))!.messages[1]).toContain(ACCOUNTS);
  });

  it("follows once the team has looked for the size", async () => {
    const shop = { checkSizeFirst: true };
    const { store, desk } = setup({ shop });
    await (await desk()).take([lineFor(plainHoodie, "M", 1, GUIDE)!]);
    const held = await (await desk()).hear(DETAILS);
    expect(held!.messages.join()).not.toContain(ACCOUNTS);
    expect(await (await at(store, { shop, ownerWrote: async () => true })).hear("ok")).toBeNull();
    expect((await (await at(store, { shop })).hear("ok"))!.outcome).toBe("order_size_check");
    const go = await (await at(store, { shop, ownerWrote: async () => true })).hear("account number bhej dein");
    expect(go!.messages[1]).toContain(ACCOUNTS);
    // From then on nobody looks for it again.
    expect((await (await at(store, { shop })).hear("account number dobara bhej dein"))!.messages[0]).toContain(ACCOUNTS);
  });

  it("went out with the button in the admin: the order goes on like any other", async () => {
    const shop = { checkSizeFirst: true };
    const pressed = async () => {
      const { store, desk } = setup({ shop });
      await (await desk()).take([lineFor(plainHoodie, "M", 1, GUIDE)!]);
      await (await desk()).hear(DETAILS);
      const [order] = store.orders;
      expect(isHeld(order!)).toBe(true);
      // What the button does (steps.ts, sizeIsThere), and what it sends.
      order!.fingerprint = order!.fingerprint!.slice(HELD.length);
      return { store, order: order!, options: { shop, replies: [[sizeFound(order!, ACCOUNTS, "roman_ur", OPEN)]] } };
    };
    const said = await pressed();
    expect(await (await at(said.store, said.options)).hear("kar di hai")).toMatchObject({ outcome: "order_claimed", messages: [askForProof("roman_ur")] });
    const seenIt = await pressed();
    const paid = await (await at(seenIt.store, seenIt.options)).hear("", picture);
    expect(paid!.alert!.text).toContain("💰 Payment proof for order #1001");
    expect(seenIt.order.status).toBe("placed");
    // Neither the accounts nor the question for the size go out a second time by themselves.
    const quiet = await pressed();
    const ok = await (await at(quiet.store, quiet.options)).hear("ok");
    expect(ok?.messages.join("\n") ?? "").not.toContain(ACCOUNTS);
    expect(ok?.alert).toBeUndefined();
    expect(isHeld(quiet.order)).toBe(false);
  });
});

describe("when the database is down", () => {
  it("the team still hears of a payment, and no reminder goes out on what may be old", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { store } = await waiting();
    const desk = await at(store);
    store.down = true;
    const said = await desk.hear("payment kar di hai");
    expect(said!.alert!.text).toContain("⚠️ The order couldn't be saved. Please note it down.");
    const other = setup();
    await (await other.desk()).take([M]);
    const late = await other.desk();
    other.store.down = true;
    expect(await late.hear(DETAILS)).toBeNull();
    expect(late.reminder()).toBeNull();
    quiet.mockRestore();
  });
});

describe("a payment that something speaks against", () => {
  const other = async (options: Options = {}) => {
    // Another customer has paid with TX123456.
    const first = await waiting({ ...options, answers: [seen({ reference: "TX123456" })] });
    await (await first.desk()).hear("", picture);
    const mine = await waiting(options);
    mine.store.others = first.store.orders.map((order) => ({ ...order, id: "other", number: 990 }));
    return mine.store;
  };

  it("reaches the team with a warning when another order was paid with it, and keeps the piece from nobody", async () => {
    const store = await other();
    const paid = await (await at(store, { answers: [seen({ reference: "tx123456" })] })).hear("", picture);
    expect(paid!.alert!.text).toContain("⚠️ Its transaction ID tx123456 stands on the payment for order #990 already.");
    // The customer hears what everybody hears: only the account knows.
    expect(paid!.messages).toHaveLength(1);
    expect(paid!.messages[0]).toContain("Order #1001 ab team ke paas hai.");
    expect(store.orders[0]!.status).toBe("placed");
    expect(holdsPieces(store.orders[0]!)).toBe(false);
    // Once the team has taken it, it does.
    expect(holdsPieces({ ...store.orders[0]!, status: "confirmed" })).toBe(true);
    // Another screenshot, of a payment of its own.
    await (await at(store, { answers: [seen({ reference: "TX999999" })] })).hear("", picture);
    expect(holdsPieces(store.orders[0]!)).toBe(true);
  });

  it("is known by its number however it is written, read or typed", async () => {
    for (const reference of ["TX 123-456", "tx123456"]) {
      const store = await other();
      const paid = await (await at(store, { answers: [seen({ reference })] })).hear("ye raha", picture);
      expect(paid!.alert!.text, reference).toContain("stands on the payment for order #990 already.");
      // The same picture once more, read a little differently.
      await (await at(store, { answers: [seen({ reference: "TX123456", paid_at: "28/09/2026" })] })).hear("", picture);
      expect(holdsPieces(store.orders[0]!), reference).toBe(false);
    }
    // In words only, on either side.
    const typed = await other();
    typed.others[0]!.internalNote = 'Payment proof, 2026-09-28 20:00: in their words, ref 12345678901 ("TID 12345678901")';
    const paid = await (await at(typed)).hear("payment kar di hai, TID 1234-5678901");
    expect(paid!.alert!.text).toContain("⚠️ Its transaction ID 1234-5678901 stands on the payment for order #990 already.");
    expect(holdsPieces(typed.orders[0]!)).toBe(false);
  });

  it("isn't doubted for being sent twice for the same order, nor for a number too short to tell", async () => {
    const { store } = await waiting();
    for (let times = 0; times < 2; times++) {
      const paid = await (await at(store, { answers: [seen({ reference: "TX123456" })] })).hear("", picture);
      expect(paid!.alert!.text).not.toContain("⚠️");
    }
    const short = await other();
    short.others[0]!.internalNote = short.others[0]!.internalNote!.replace("TX123456", "1234");
    expect((await (await at(short, { answers: [seen({ reference: "1234" })] })).hear("", picture))!.alert!.text).not.toContain("⚠️");
  });

  it("went to somebody else, or was made before the order", async () => {
    const { store } = await waiting();
    const paid = await (await at(store, { answers: [seen({ paid_to: "Sana Traders", paid_on: "2026-09-12" })] })).hear("", picture);
    expect(paid!.alert!.text).toContain("⚠️ It says the money went to Sana Traders, which doesn't look like your account.\n⚠️ It is from 12 September 2026, before this order was made.");
    expect(store.orders[0]!.internalNote).toContain("Check this payment, 2026-09-28 21:00: It is from 12 September 2026");
    expect(paid!.messages.join()).not.toMatch(/Sana|September/);
    expect(holdsPieces(store.orders[0]!)).toBe(true);
  });

  it("still reaches the team when nobody can look for other orders", async () => {
    const { store } = await waiting();
    store.paidWith = async () => Promise.reject(new Error("The database is down"));
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const paid = await (await at(store, { answers: [seen({ reference: "TX123456" })] })).hear("", picture);
    expect(paid!.alert!.text).toContain("💰 Payment proof for order #1001");
    expect(store.orders[0]!.status).toBe("placed");
    // Nor when the check itself goes wrong.
    const broken = await waiting();
    const desk = await at(broken.store, { answers: [seen({ reference: "TX123456" })] });
    Object.assign(desk, { doubts: () => { throw new Error("A mistake in the check"); } });
    expect((await desk.hear("", picture))!.alert!.text).toContain("💰 Payment proof for order #1001");
    expect(broken.store.orders[0]!.status).toBe("placed");
    errors.mockRestore();
  });
});

describe("the last piece", () => {
  const one = { ...hoodie, variants: hoodie.variants.map((variant) => ({ ...variant, stockQty: 1 })) };
  const catalog = [one, cap];
  const FIRST = "jis ki payment pehle aayegi, usi ko milega";

  it("goes to who pays first, and both buyers read that with the total", async () => {
    const { store, desk } = setup({ catalog });
    await (await desk()).take([M]);
    const total = await (await at(store, { catalog })).hear(DETAILS);
    expect(total!.messages[0]).toContain(FIRST);
    expect(total!.messages.at(-1)).toContain(ACCOUNTS);
    // There are three of it.
    const plenty = setup();
    await (await plenty.desk()).take([M]);
    expect((await (await at(plenty.store)).hear(DETAILS))!.messages.join()).not.toContain(FIRST);
  });

  it("is no longer to be paid for by the others once somebody has", async () => {
    const mine = await waiting({ catalog });
    const theirs = await waiting({ catalog });
    theirs.store.others = mine.store.orders.map((order) => ({ ...order, id: "other", number: 990 }));
    const paid = await (await at(theirs.store, { catalog, answers: [seen({})] })).hear("", picture);
    expect(paid!.alert!.text).toContain("⚠️ That was the last of BDG Hoodie, size M, and order #990 has your account numbers for it. Please tell them in their chat not to pay.");

    mine.store.others = theirs.store.orders.map((order) => ({ ...order, id: "paid", number: 991 }));
    const desk = await at(mine.store, { catalog });
    for (const said of [desk.reminder(), desk.waitsFor()]) {
      expect(said).toContain("*BDG Hoodie*, size M abhi khatam ho gaya hai");
      expect(said).toContain("Order #1001 ki payment ab na karein.");
      expect(said).not.toContain("payment karke screenshot");
    }
  });

  it("leaves the rest of an order to be paid, once they have the new total", async () => {
    const mine = setup({ catalog });
    await (await mine.desk()).take([M, lineFor(cap, null, 1, GUIDE)!]);
    await (await at(mine.store, { catalog })).hear(DETAILS);
    const theirs = await waiting({ catalog, answers: [seen({})] });
    await (await theirs.desk()).hear("", picture);
    mine.store.others = theirs.store.orders.map((order) => ({ ...order, id: "paid", number: 991 }));
    const said = (await at(mine.store, { catalog })).reminder();
    expect(said).toContain("Order #1001 ka purana total ab na bhejein.");
    const now = await (await at(mine.store, { catalog, replies: [[said!]] })).hear("ok");
    expect(now!.outcome).toBe("order_accounts");
    expect(now!.messages.join("\n")).toContain("*Total: Rs 2,750*");
    expect(mine.store.orders[0]!.lines.map(({ name }) => name)).toEqual(["NY Cap"]);
  });
});
