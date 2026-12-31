import { describe, expect, it } from "vitest";
import type { Language } from "@huzaifa/contracts";
import { GUIDE, hoodie, jeans } from "../agent/test-chat";
import { holdsPieces } from "./holds";
import { lineFor, ON_DELIVERY } from "./order";
import { readByRules } from "./read";
import { ACCOUNTS, DETAILS, M, picture, seen, setup, waiting, type Options } from "./test-desk";

// Cash on delivery where the shop offers it: all of it at the door, and no piece is kept before they confirm.

const CASH = { cashOnDelivery: true };
const cash = (options: Options = {}): Options => ({ ...options, shop: { ...CASH, ...options.shop } });
// They have the total and were asked to confirm it.
const asked = async (options: Options = {}) => {
  const all = setup(cash(options));
  const desk = (more: Options = {}) => setup(cash({ ...options, store: all.store, answers: undefined, ...more })).desk();
  await (await desk()).take([M]);
  await (await desk()).hear("COD");
  const summary = (await (await desk()).hear(DETAILS))!;
  // As in the chat: our last reply is known.
  const next = (more: Options = {}) => desk({ replies: [summary.messages], ...more });
  return { store: all.store, summary, desk, next };
};

describe("cash on delivery", () => {
  it("is offered with the accounts, and only where the shop allows it", async () => {
    const offered = setup(cash());
    const opened = await (await offered.desk()).take([M]);
    expect(opened!.messages[0]).toContain("bank transfer ya cash on delivery");
    const billed = await (await offered.desk()).hear(DETAILS);
    expect(billed!.messages[1]).toContain(ACCOUNTS);
    expect(billed!.messages[1]).toContain('"COD" likh dein');
    const off = setup();
    expect((await (await off.desk()).take([M]))!.messages[0]).not.toMatch(/cash on delivery/i);
    expect((await (await off.desk()).hear(DETAILS))!.messages[1]).not.toMatch(/COD/);
    // Dearer than the courier may collect.
    const dear = setup(cash({ shop: { codUpToPkr: 2_749 } }));
    await (await dear.desk()).take([M]);
    expect((await (await dear.desk()).hear(DETAILS))!.messages[1]).not.toMatch(/COD/);
  });

  it("asks them to confirm the total first, and keeps no piece until they do", async () => {
    const { store, summary, next } = await asked();
    expect(summary.outcome).toBe("order_to_confirm");
    expect(summary.messages[0]).toContain("*Total: Rs 2,750*");
    expect(summary.messages[1]).toContain("Parcel milne par courier ko *Rs 2,750* dene honge, pehle kuch nahi dena.");
    expect(summary.messages[1]).toContain('Order #1001 pakka karne ke liye yahan "confirm" likh dein.');
    expect(summary.messages.join()).not.toContain("TEST");
    expect(summary.alert).toMatchObject({ handoff: false });
    expect(store.orders[0]).toMatchObject({ status: "draft", cod: true });
    expect(store.orders[0]!.fingerprint).toMatch(new RegExp(`^${ON_DELIVERY}`));
    expect(holdsPieces(store.orders[0]!)).toBe(false);

    const placed = await (await next()).hear("confirm");
    expect(placed!.outcome).toBe("order_cod");
    expect(placed!.messages).toHaveLength(1);
    expect(placed!.messages[0]).toContain("Order #1001 team ke paas hai ✅");
    expect(placed!.messages[0]).toContain("*Rs 2,750*");
    expect(placed!.alert).toMatchObject({ handoff: true, reason: "Wants cash on delivery for order #1001" });
    expect(placed!.alert!.text).toContain("confirmed by the customer, cash on delivery");
    expect(store.orders[0]).toMatchObject({ status: "placed", cod: true });
    expect(holdsPieces(store.orders[0]!)).toBe(true);
    // "Mera order kab aayega?"
    expect((await next()).waitsFor()).toContain("dispatch");
  });

  it("takes an ok only right below the question", async () => {
    const yes = await asked();
    expect((await (await yes.next()).hear("ok"))!.outcome).toBe("order_cod");
    const other = await asked();
    const again = await (await other.desk({ replies: [["Delivery 3 din mein hoti hai."]] })).hear("ok");
    expect(again!.messages).toEqual(['Order #1001 pakka karne ke liye yahan "confirm" likh dein.']);
    expect(other.store.orders[0]!.status).toBe("draft");
    // After the team has written, it may be about that. "Confirm" can't be.
    const team = await asked();
    expect(await (await team.next({ ownerWrote: async () => true })).hear("ok")).toBeNull();
    expect(team.store.orders[0]!.status).toBe("draft");
  });

  it("places nothing on a no, a later or a question", async () => {
    for (const text of ["ok kal confirm karunga", "confirm?", "abhi nahi", "COD"]) {
      const { store, next } = await asked();
      await (await next()).hear(text);
      expect(store.orders[0]!.status, text).toBe("draft");
    }
  });

  it("answers what they ask beside it", async () => {
    const { store, next } = await asked();
    expect(await (await next()).hear("Confirm. Kab tak aayega?")).toMatchObject({ outcome: "order_cod", rest: "Kab tak aayega?" });
    expect(store.orders[0]!.status).toBe("placed");
  });

  it("shows them the new total before they confirm a changed order", async () => {
    const { store, next } = await asked();
    const dearer = await (await next({ shop: { deliveryFeePkr: 400 } })).hear("confirm");
    expect(dearer!.outcome).toBe("order_to_confirm");
    expect(dearer!.messages.join("\n")).toContain("*Rs 2,900*");
    expect(dearer!.alert).toBeUndefined();
    expect(store.orders[0]!.status).toBe("draft");
    const changed = await asked();
    const larger = await (await changed.next()).hear("L kar dein");
    expect(larger!.messages.join("\n")).toMatch(/size L[\s\S]*"confirm"/);
    expect((await (await changed.next({ replies: [larger!.messages] })).hear("ok"))!.outcome).toBe("order_cod");
    expect(changed.store.orders[0]!.lines[0]!.size).toBe("L");
  });

  it("doesn't place what somebody else has bought meanwhile", async () => {
    const { store, next } = await asked();
    const gone = [{ ...hoodie, variants: hoodie.variants.filter(({ size }) => size !== "M") }];
    const reply = await (await next({ catalog: gone })).hear("confirm");
    expect(reply!.outcome).toBe("order_sold_out");
    expect(reply!.messages.join()).not.toMatch(/payment/i);
    expect(store.orders[0]!.status).toBe("cancelled");
  });

  it("goes over to the transfer and back", async () => {
    const { store, next } = await asked();
    const transfer = await (await next()).hear("account");
    expect(transfer!.messages[1]).toContain(ACCOUNTS);
    expect(store.orders[0]).toMatchObject({ status: "draft", cod: false });
    const back = await (await next({ replies: [transfer!.messages] })).hear("COD");
    expect(back!.outcome).toBe("order_to_confirm");
    // The owner has heard of it once.
    expect([transfer!.alert, back!.alert]).toEqual([undefined, undefined]);
    const paid = await asked({});
    const proof = await (await setup(cash({ store: paid.store, answers: [seen({})] })).desk()).hear("", picture);
    expect(proof!.alert!.text).toContain("💰 Payment proof for order #1001");
    // They never wrote that they confirm it, and nobody tells them to pay the courier.
    expect((await paid.next()).waitsFor()).not.toContain("courier");
  });

  it("has dearer orders paid by transfer, and says why", async () => {
    const { store, summary } = await asked({ shop: { codUpToPkr: 2_749 } });
    expect(summary.messages.join("\n")).toContain(ACCOUNTS);
    expect(store.orders[0]!.cod).toBe(false);
    const { store: grown, next } = await asked({ shop: { codUpToPkr: 3_000 } });
    const more = await (await next()).take([lineFor(jeans, jeans.variants[0]!.size, 1, GUIDE)!]);
    expect(more!.messages[0]).toContain("Cash on delivery Rs 3,000 tak ke order par hoti hai.");
    expect(more!.messages.join("\n")).toContain(ACCOUNTS);
    expect(grown.orders[0]).toMatchObject({ status: "draft", cod: false });
  });

  it("warns the team, not the customer, when a parcel of theirs came back before", async () => {
    const { store, next } = await asked();
    store.parcelsBack = [{ number: 990, phone: "923001112223" }, { number: 991, phone: "923009999999" }];
    const placed = await (await next()).hear("confirm");
    expect(placed!.alert!.text).toContain("⚠️ Order #990 with cash on delivery came back from this customer before. Better call them first.");
    expect(placed!.messages.join()).not.toContain("990");
  });

  it("reminds them to confirm, and cancels on their word", async () => {
    const { store, desk, next } = await asked();
    expect((await desk({ replies: [["Hoodie Rs 2,500 ki hai."]] })).reminder()).toContain('"confirm"');
    expect((await next()).waitsFor()).toContain('"confirm"');
    const cancelled = await (await next()).hear("cancel kar dein");
    expect(cancelled!.outcome).toBe("order_cancelled");
    expect(store.orders[0]!.status).toBe("cancelled");
  });

  it("works in every language, by the words it tells them to write", async () => {
    for (const language of ["en", "roman_ur", "ur"] satisfies Language[]) {
      const { store, summary, next } = await asked({ language });
      const words = [...summary.messages[1]!.matchAll(/"([^"]+)"/g)].map(([, word]) => word!);
      expect(words[0]).toBe("confirm");
      // The other word takes them to the transfer.
      expect(readByRules(words[1]!, []).wants).toBe("accounts_again");
      expect((await (await next()).hear(words[0]!))!.messages[0]).toContain("*Rs 2,750*");
      expect(store.orders[0]!.status).toBe("placed");
    }
  });

  it("leaves it to the team where the shop doesn't offer it", async () => {
    const { store, desk } = await waiting();
    const reply = await (await desk()).hear("COD");
    expect(reply!.messages[1]).toContain("team aap ka order #1001 isi chat mein aap se confirm kar legi");
    expect(store.orders[0]).toMatchObject({ status: "placed", cod: true });
  });
});
