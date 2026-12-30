import { describe, expect, it } from "vitest";
import { hoodie } from "../agent/test-chat";
import { settledLine, teamNote, withTeamNote } from "./notes";
import { REASON } from "./reasons";
import { cap, M, NOW, picture, seen, setup, waiting, type Options } from "./test-desk";
import type { MemoryOrderStore } from "./test-store";

// The team works on the same orders in the admin, also right while the bot is answering.

const HOUR = 60 * 60_000;
const at = (store: MemoryOrderStore, options: Options = {}) => setup({ ...options, store }).desk();
const ID = "order-1001";

describe("an order that the team takes while the bot is answering", () => {
  it("stays the only one, and what they want goes to the team", async () => {
    for (const [words, reason] of [["L kar dein", REASON.change], ["M ki jagah L kar dein", REASON.change], ["2 piece kar dein", REASON.change], ["order cancel kar dein", REASON.cancel]] as const) {
      const { store } = await waiting();
      const desk = await at(store);
      store.meanwhile = () => store.move(ID, "confirmed");
      const said = await desk.hear(words);
      expect(store.orders, words).toHaveLength(1);
      expect(store.orders[0]).toMatchObject({ status: "confirmed", lines: [{ size: "M", quantity: 1 }] });
      expect(said!.alert, words).toMatchObject({ handoff: true, reason: reason(1001) });
      expect(said!.messages.join("\n")).not.toContain("TEST");
    }
  });

  it("isn't opened anew when the team has cancelled it", async () => {
    const { store } = await waiting();
    const desk = await at(store);
    store.meanwhile = () => store.move(ID, "cancelled");
    const said = await desk.hear("L kar dein");
    expect(store.orders).toHaveLength(1);
    expect(said!.alert).toMatchObject({ handoff: true, reason: REASON.change(1001) });
    // They wanted just that.
    const other = await waiting();
    const cancelling = await at(other.store);
    other.store.meanwhile = () => other.store.move(ID, "cancelled");
    const cancelled = await cancelling.hear("order cancel kar dein");
    expect(cancelled).toMatchObject({ outcome: "order_cancelled" });
    expect(cancelled!.alert).toBeUndefined();
    expect(other.store.orders).toHaveLength(1);
  });

  it("gets the size they answer with, when it was taken after we asked for it", async () => {
    for (const [asks, answer] of [["size barha dein", "XL"], ["size change karna hai", "XL aur 2 bhej dein"], ["XXL kar dein", "to phir large"], ["size change karna hai", "l"]] as const) {
      const { store } = await waiting();
      const asked = await (await at(store)).hear(asks);
      expect(asked!.messages.join(), asks).toContain("Kaunsa size chahiye?");
      store.move(ID, "confirmed");
      const said = await (await at(store, { replies: [asked!.messages] })).hear(answer);
      expect(said, answer).toMatchObject({ outcome: "order_change_asked", alert: { handoff: true, reason: REASON.change(1001) } });
      expect(said!.alert!.text, answer).toContain(`They wrote: "${answer}"`);
      expect(store.orders, answer).toMatchObject([{ status: "confirmed", lines: [{ size: "M", quantity: 1 }] }]);
      // Nothing about its size.
      for (const other of ["ok", "XL hai?"]) expect(await (await at(store, { replies: [asked!.messages] })).hear(other), other).toBeNull();
    }
  });

  it("isn't cancelled when its piece sells out in the same moment", async () => {
    const { store } = await waiting();
    const gone = { ...hoodie, variants: hoodie.variants.map((variant) => ({ ...variant, stockQty: 0 })) };
    const desk = await at(store, { catalog: [gone, cap] });
    store.meanwhile = () => store.move(ID, "confirmed");
    const said = await desk.hear("phone 0321 7654321 likh dein");
    expect(store.orders).toHaveLength(1);
    expect(store.orders[0]).toMatchObject({ status: "confirmed", details: { phone: "923001112223" } });
    expect(said!.alert).toMatchObject({ handoff: true, reason: REASON.change(1001) });
  });

  it("keeps a new piece they add apart from it", async () => {
    // It is on its way out: another piece is another order, as it is a minute later.
    const { store } = await waiting();
    const desk = await at(store);
    store.meanwhile = () => store.move(ID, "confirmed");
    await desk.take([{ ...M, size: "L", variant: "L" }]);
    expect(store.orders.filter(({ status }) => status === "confirmed")).toMatchObject([{ lines: [{ size: "M" }] }]);
    expect(store.orders.length).toBeLessThanOrEqual(2);
  });
});

describe("the team's own note", () => {
  it("is kept when they write it while the bot is answering", async () => {
    const { store } = await waiting();
    const desk = await at(store, { answers: [seen({})] });
    store.meanwhile = () => {
      store.orders[0]!.internalNote = withTeamNote(store.orders[0]!, "Ask for a black one");
    };
    await desk.hear("", picture);
    expect(teamNote(store.orders[0]!)).toBe("Ask for a black one");
    expect(store.orders[0]!.internalNote).toContain("Payment proof, 2026-09-28 21:00: Rs 2,750");
  });
});

describe("a wish that the team has settled", () => {
  it("reaches the team again when they ask for something once more", async () => {
    const { store } = await waiting();
    store.move(ID, "confirmed");
    const ask = async (now: Date) => (await (await at(store, { now })).hear("size L kar dein"))?.alert;
    expect(await ask(NOW)).toMatchObject({ handoff: true, reason: REASON.change(1001) });
    // The same words again, and the team still has them in front of it.
    expect(await ask(new Date(NOW.getTime() + 5 * 60_000))).toBeUndefined();
    const settled = new Date(NOW.getTime() + HOUR);
    store.orders[0]!.internalNote += `\n${settledLine("Size L instead of M", settled)}`;
    expect(await ask(new Date(settled.getTime() + 5 * 60_000))).toMatchObject({ handoff: true, reason: REASON.change(1001) });
  });
});
