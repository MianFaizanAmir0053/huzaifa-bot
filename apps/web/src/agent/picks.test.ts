import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { cardNameIndex } from "./memory";
import { byPrice, namesakesOf, pickedEarlier } from "./picks";
import { bot, hoodie, item, order, reply, said, turn } from "./test-chat";

// The shop's own names repeat: "Zara Hoodie" is one piece at Rs 5,500 and another at Rs 1,850.

const dear = { ...item("66666666-6666-4666-8666-666666666666", "Zara Hoodie", "hoodie", ["Ask us"]), sku: "ZARA12", pricePkr: 5500 };
const cheap = { ...item("77777777-7777-4777-8777-777777777777", "Zara Hoodie", "hoodie", ["Ask us"]), sku: "ZA01", pricePkr: 1850 };
const baggy = { ...item("88888888-8888-4888-8888-888888888888", "Zara Hoodie Baggy", "hoodie", ["Ask us"]), pricePkr: 1650 };
const twin = { ...item("99999999-9999-4999-8999-999999999999", "Zara Hoodie", "hoodie", ["Ask us"]), pricePkr: 1850 };
const shop = [hoodie, dear, cheap, baggy];
const list = (...products: CatalogItem[]) =>
  bot(["Ye dekhein 👇", ...products.map((product, index) => `${index + 1}. *${product.name}*\nQeemat: Rs ${product.pricePkr.toLocaleString("en-US")}`), "Apna size bata dein, hum check kar lenge."].join("\n\n"));
const shown = [said("zara hoodie hai?"), list(dear, cheap, baggy)];
const product = (piece: CatalogItem) => `Product: ${piece.name} (${piece.sku}), Rs ${piece.pricePkr.toLocaleString("en-US")}\n`;
const both = `They may mean:\n1. Zara Hoodie (${dear.sku}), Rs 5,500, size M`;

describe("one of several pieces with one name", () => {
  it("is known by its price", () => {
    for (const words of ["1850", "Rs 1,850 wali", "1850/- wala M mein", "sasti wali", "the cheaper one", "سستی والی"]) expect(byPrice(words, [dear, cheap]), words).toEqual([cheap]);
    for (const words of ["5500 wli", "mehngi wali", "expensive one"]) expect(byPrice(words, [dear, cheap]), words).toEqual([dear]);
    for (const words of ["M, chest 42", "sasti wali dikhao", "2000 tak", "order kar dein"]) expect(byPrice(words, [dear, cheap]), words).toEqual([]);
  });

  it("is not a longer name, nor a sold-out piece", () => {
    const gone = { ...twin, variants: twin.variants.map((variant) => ({ ...variant, stockQty: 0 })) };
    expect(namesakesOf(cheap, [...shop, gone])).toEqual([cheap, dear]);
  });
});

describe("a piece picked some messages ago", () => {
  const picked = (...messages: ReturnType<typeof said>[]) => pickedEarlier(messages, undefined, cardNameIndex(shop), new Map(shop.map((piece) => [piece.id, piece])))?.sku;

  it("stays the one they mean until new cards come", () => {
    const size = bot("Aap kaunsa size pehente hain?");
    expect(picked(...shown, said("2"), size, said("M, chest 42"))).toBe(cheap.sku);
    expect(picked(...shown, said("doosri wali"), said("jaldi batao"), size)).toBe(cheap.sku);
    expect(picked(...shown, said("1650 wali"), size, said("nahi, 5500 wali"), size)).toBe(dear.sku);
    expect(picked(...shown, said("2"), size, said("jeans?"), list(hoodie, baggy), said("M"))).toBeUndefined();
    expect(picked(...shown, said("delivery kitne ki hai?"))).toBeUndefined();
    // "Sasti wali" answers which one; on its own it looks for others.
    expect(picked(said("zara hoodie?"), list(dear, cheap), bot("In mein se kaunsi pasand aayi?"), said("sasti wali"), size)).toBe(cheap.sku);
    expect(picked(said("zara hoodie?"), list(dear, cheap), said("koi sasti?"), size)).toBeUndefined();
    // "2" answers how many.
    expect(picked(...shown, said("chahiye"), bot("Kitne pieces chahiye?"), said("2"))).toBeUndefined();
  });
});

describe("an order for a name that several pieces have", () => {
  const zara = () => order("Zara Hoodie, size M");
  const which = () => reply({ messages: ["Kaunsi wali chahiye, 1 ya 2?"], show_products: ["P1", "P2"] });

  it("waits until they said which one", async () => {
    const { said: out, alert, bodies } = await turn("zara hoodie M order karna hai", [], [zara(), which()], true, shop);
    expect(alert).toBe("");
    expect(out).toContain("Kaunsi wali chahiye");
    expect(out).toContain("1. *Zara Hoodie*\nQeemat: Rs 5,500\n\n2. *Zara Hoodie*\nQeemat: Rs 1,850");
    expect(bodies[0]).toMatch(/The shop has 2 pieces of the name they gave: P\d \(Rs 5,500\), P\d \(Rs 1,850\)/);
    expect(bodies[1]).toContain("order: the shop has 2 pieces of that name");
  });

  it("doesn't promise them the team before they picked", async () => {
    const promises = reply({ messages: ["Ye dekhein, kaunsi wali chahiye, pehli ya doosri?", "Team aap se size confirm karne ke liye yahan rabta karegi."], show_products: ["P1", "P2"] });
    const { said: out, alert, bodies } = await turn("zara hoodie M order karna hai", [], [zara(), promises], true, shop);
    expect(alert).toBe("");
    expect(out).toContain("kaunsi wali chahiye, pehli ya doosri?");
    expect(out).not.toMatch(/rabta/);
    // A typed price would be cut out of the question.
    expect(bodies[1]).toContain("ask which one without typing a price");
  });

  it("reaches the team as the piece they picked, by place, price or code", async () => {
    for (const [text, piece] of [["doosri wali M order kar dein", cheap], ["1850 wali M order kar dein", cheap], ["sasti wali M order kar dein", cheap], ["pehli wali M mein order kar dein", dear], [`${cheap.sku} M order kar dein`, cheap]] as const) {
      const { alert } = await turn(text, shown, [zara()], true, shop);
      expect(alert, text).toContain(product(piece));
      expect(alert, text).toContain("Size: M (chest 38-40 in");
    }
    const answered = await turn("1850", [said("zara hoodie M order karna hai"), list(dear, cheap), bot("Kaunsi wali chahiye?")], [zara()], true, shop);
    expect(answered.alert).toContain(product(cheap));
  });

  it("remembers what they picked while the size was asked", async () => {
    const history = [...shown, said("2"), bot("Aap kaunsa size pehente hain?"), said("M, chest 42"), bot("Aap ne M kaha, lekin chest 42 par *Zara Hoodie* mein L sahi rahega. Order kar dein?")];
    const { alert, bodies } = await turn("order kar dein", history, [zara()], true, shop);
    expect(bodies).toEqual([]);
    expect(alert).toContain(`${product(cheap)}Size: M (chest 38-40 in`);
    expect(alert).toContain("Their chest: 42 in (size L by the chart)");
    // The model knows it too, when there is something else to answer, and so do the rules.
    const asks = "order kar dein, delivery kab tak hogi?";
    const answered = await turn(asks, history, [zara()], true, shop);
    const ref = answered.bodies[0]!.match(/\[(P\d+)\] Zara Hoodie[^[]*1,850/)![1];
    expect(answered.bodies[0]).toContain(`they picked ${ref}: that's the one they mean`);
    for (const { alert: called } of [answered, await turn(asks, history, undefined, true, shop)]) expect(called).toContain(product(cheap));
  });

  it("goes to the team with all of them when they didn't say, and as the only one they saw", async () => {
    const asked = [said("zara hoodie M order karna hai"), list(dear, cheap), bot("Kaunsi wali chahiye?")];
    const { alert } = await turn("jo bhi achi ho order kar dein", asked, [zara()], true, shop);
    expect(alert).toContain(`${both}, 3 in stock (sizes not recorded, please check the shelf)\n2. Zara Hoodie (${cheap.sku}), Rs 1,850, size M, 3 in stock`);
    const one = await turn("zara wali M order kar dein", [said("hoodies?"), list(hoodie, cheap)], [zara()], true, shop);
    expect(one.alert).toContain(product(cheap));
  });

  it("is asked about after a question on the whole list, too", async () => {
    const pasand = [said("hoodies?"), list(hoodie, dear, cheap), bot("In mein se kaunsi pasand aayi?")];
    expect((await turn("zara hoodie M order kar dein", pasand, [zara(), which()], true, shop)).alert).toBe("");
  });

  it("keeps its piece when their chest follows the order", async () => {
    const ordered = [...shown, said("1850 wali M order kar dein"), bot("Ji bilkul, *Zara Hoodie* mein M size team se confirm karna hoga.\n\nSize M: chest 38-40 in\nRecommended: apna exact chest bhi inches mein bata dein, team usi hisaab se fitting dekh legi.")];
    const after = async (request: string) => (await turn("39", ordered, undefined, true, shop, undefined, undefined, request)).alert;
    expect(await after("Wants to order: Zara Hoodie, size M")).toContain(`Reason: Sent their exact chest, 39 in (Wants to order: Zara Hoodie, size M)\n${product(cheap)}`);
    expect(await after("Ordered on the website: Zara Hoodie (ZARA12), size M")).toContain(product(dear));
  });

  it("shows two that look the same once, and tells the team both codes", async () => {
    const confirms = () => [reply({ messages: ["Team confirm karegi."], show_products: ["P1", "P2"], handoff: { requested: true, reason: "Wants to order: Zara Hoodie, size M" } })];
    const asked = await turn("zara hoodie M order karna hai, delivery kab tak hogi?", [], confirms(), true, [hoodie, cheap, twin]);
    expect(asked.said.match(/\*Zara Hoodie\*\nQeemat: Rs 1,850/g)).toHaveLength(1);
    // Code hands the order over by itself when that is all they say.
    const only = await turn("zara hoodie M order karna hai", [], confirms(), true, [hoodie, cheap, twin]);
    expect(only.bodies).toEqual([]);
    expect(only.said.match(/\*Zara Hoodie\*/g)).toHaveLength(1);
    for (const { alert } of [asked, only]) expect(alert).toMatch(new RegExp(`They may mean:\\n1\\. Zara Hoodie \\((${cheap.sku}|${twin.sku})\\), Rs 1,850.*\\n2\\. Zara Hoodie \\((${cheap.sku}|${twin.sku})\\), Rs 1,850`));
  });
});
