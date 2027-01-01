import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { withoutHeld } from "../orders/holds";
import { MemoryOrderStore } from "../orders/test-store";
import { card, chat, hoodie, kidsTee, L_MEASURES, plainHoodie, reply, said, turn } from "./test-chat";

// A piece whose size was noted when it was the last one (catalog/last-piece.ts): customers hear which size is left.

const site = "https://shop.example.pk";
const noted = (product: CatalogItem, size: string, left = 1): CatalogItem => ({
  ...product,
  variants: withoutHeld(product.id, [{ size: "Ask us", normalizedSize: "ASKUS", stockQty: 0 }, { size, normalizedSize: size.toUpperCase().replace(/ /g, ""), stockQty: left }], new Map()),
});
const zara = noted(plainHoodie, "L");
const ask = (text: string, { product = zara, answers, siteUrl = site as string | undefined }: { product?: CatalogItem; answers?: Response[]; siteUrl?: string } = {}) =>
  turn(text, [said("zara hoodie hai?"), card(product)], answers, true, [hoodie, product], siteUrl);
const onlyL = `*Zara Hoodie* mein sirf L size bacha hai.\nYe size chahiye ho to yahan se order kar dein: ${site}/product/44444?size=L`;

describe("the last piece, in a size that was noted", () => {
  it("is offered to who asks for another size, in their language", async () => {
    expect(await ask("M hai?")).toMatchObject({ said: onlyL, alert: "" });
    expect((await ask("do you have it in M?")).said).toBe(`*Zara Hoodie*: only size L is left.\nIf that size fits you, order it here: ${site}/product/44444?size=L`);
    expect((await ask("کیا M سائز ہے؟")).said).toBe(`*Zara Hoodie* میں صرف L سائز بچا ہے۔\nیہ سائز چاہیے ہو تو یہاں سے آرڈر کر دیں: ${site}/product/44444?size=L`);
  });

  it("can only be ordered in that size", async () => {
    expect(await ask("M order kar dein")).toMatchObject({ said: onlyL, alert: "" });
    const { alert } = await ask("L order kar dein");
    expect(alert).toContain(`Product: Zara Hoodie (44444), Rs 2,500\nSize: L (${L_MEASURES})\n`);
    // Nobody has to look at the shelf for it.
    expect(alert).not.toContain("not recorded");
  });

  it("is there for who wants that size, until it is sold", async () => {
    expect((await ask("L hai?")).said).toBe(`*Zara Hoodie* mein L size available hai.\nYahan se order kar dein: ${site}/product/44444?size=L`);
    expect((await ask("5-6 years hai?", { product: noted(kidsTee, "5-6 years") })).said).toContain("mein 5-6 years size available hai.");
    for (const text of ["L hai?", "M hai?"]) expect((await ask(text, { product: noted(plainHoodie, "L", 0) })).said, text).toMatch(/^\*Zara Hoodie\* mein [LM] size abhi khatam hai\.\n/);
  });

  it("is said once, however the AI puts it", async () => {
    const says = (...messages: string[]) => [reply({ messages })];
    const answer = await ask("M hai?", { answers: says("{{size:P1:M}}, lekin {{sizes:P1}}. Chalega?") });
    expect(answer.bodies[0]).toContain("[P1] Zara Hoodie — hoodie, winter — Rs 2,500 — in stock: L");
    expect(answer.said).toMatch(/^\*Zara Hoodie\* mein sirf L size bacha hai\. Chalega\?/);
    expect((await ask("do you have M?", { answers: says("{{size:P1:M}}, but it's {{sizes:P1}}. Would that do?") })).said).toMatch(/^\*Zara Hoodie\*: only size L is left\. Would that do\?/);
    expect((await ask("L hai?", { answers: says("Ji {{size:P1:L}}, aur {{sizes:P1}}.") })).said).toMatch(/^Ji \*Zara Hoodie\* mein L size available hai\./);
  });

  it("goes through as an order in the chat", async () => {
    const catalog = [hoodie, zara];
    const orders = new MemoryOrderStore(catalog);
    const shop = { takesOrders: true, paymentAccounts: "Test Bank\nAccount: 0000-TEST-0000", deliveryFeePkr: 250 };
    const [, another, its] = await chat(["zara hoodie hai?", "M order kar dein", "L order kar dein"], catalog, site, { orders, shop });
    expect(another!.said).toBe(onlyL);
    expect(its!.said).toContain("Zara Hoodie");
    expect(orders.orders.map(({ status, lines }) => [status, lines.map(({ name, size, variant }) => [name, size, variant])])).toEqual([["draft", [["Zara Hoodie", "L", "L"]]]]);
  });
});
