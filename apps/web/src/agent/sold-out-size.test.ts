import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { ASK, bot, card, hoodie, item, jeans, L_MEASURES, order, plainHoodie, reply, said, turn } from "./test-chat";

// A size the shop has recorded as sold out: the customer hears which sizes are left, and the team gets no order for it.

const site = "https://shop.example.pk";
const page = (product: CatalogItem, size = "") => `${site}/product/${product.sku.toLowerCase()}${size && `?size=${size}`}`;
const without = (product: CatalogItem, gone: string): CatalogItem => ({ ...product, variants: product.variants.map((variant) => (variant.size === gone ? { ...variant, stockQty: 0 } : variant)) });
const noM = without(hoodie, "M");
const no32 = without(jeans, "32");
const trouser = without(item("66666666-6666-4666-8666-666666666666", "Closure Trouser", "trouser", ["S", "M", "L"]), "M");
const shop = [noM, plainHoodie, no32, trouser];
const one = [said("bdg hoodie hai?"), card(noM)];
const two = [said("hoodie dikhao"), card(noM), card(plainHoodie)];
const rules = (text: string, history = one, siteUrl: string | undefined = site) => turn(text, history, undefined, true, shop, siteUrl);
const left = `*BDG Hoodie* mein M size abhi khatam hai, lekin S, L aur XL size available hain.\nInmein se koi size chahiye ho to yahan chun kar order kar dein: ${page(noM)}`;

describe("a size that is sold out", () => {
  it("says which sizes are left instead of taking the order", async () => {
    for (const text of ["M hai?", "mujhe M chahiye", "M size wala order kar do", "M final kar dein"]) expect(await rules(text), text).toMatchObject({ said: left, alert: "" });
    // The size came first, or answers the question before their order.
    expect(await rules("order kar dein", [said("mera size M hai, bdg hoodie hai?"), card(noM)])).toMatchObject({ said: left, alert: "" });
    for (const text of ["M", "chest 39 hai"]) expect(await rules(text, [...one, said("order kar dein"), bot(ASK)]), text).toMatchObject({ said: left, alert: "" });
    // The one they mean out of several, or name themselves.
    for (const text of ["pehli wali mein M hai?", "pehli wali M order kar dein", "bdg wali M final kar dein"]) expect(await rules(text, two), text).toMatchObject({ said: left, alert: "" });
    expect((await rules("BDG hoodie M order karni hai", [])).said).toBe(left);
    // One it never came in.
    expect((await rules("XXXL order kar dein")).said).toMatch(/^\*BDG Hoodie\* XXXL size mein nahi aata, lekin S, L aur XL size available hain\./);
  });

  it("does so by the waist too", async () => {
    expect((await rules("32 order kar dein", [said("jeans dikhao"), card(no32)])).said).toMatch(/^\*Levi's 511 Black Jeans\* mein 32 size abhi khatam hai, lekin 30 aur 34 size available hain\./);
    expect((await rules("33 waist, order kar dein", [said("trouser dikhao"), card(trouser)])).said).toMatch(/^33 inch waist ke hisaab se size M banta hai\.\n\*Closure Trouser\* mein M size abhi khatam hai, lekin S aur L size available hain\./);
  });

  it("still sends the team every order it can go on with", async () => {
    expect((await rules("L order kar dein")).alert).toContain(`Product: BDG Hoodie (11111), Rs 2,500\nSize: L (${L_MEASURES})\n`);
    // Not recorded: the team checks the shelf.
    expect((await rules("doosri wali M order kar dein", two)).alert).toMatch(/Product: Zara Hoodie \(44444\), Rs 2,500\nSize: M \(chest 38-40 in, [^)]*\)\nIn stock: 3\nSizes: not recorded for this piece, please check the shelf/);
    // Several pieces: the team hears which one is short.
    const both = await rules("hoodie M aur jeans 30 order kar dein", [said("hoodie aur jeans"), card(noM), card(no32)]);
    expect(both.alert).toContain("1. BDG Hoodie (11111), Rs 2,500, 9 in stock (size M is not in stock by our records)\n2. Levi's 511 Black Jeans (33333), Rs 2,500, size 30, 3 in stock\n");
  });

  it("holds the AI to it", async () => {
    const withAi = (text: string, answers: Response[]) => turn(text, one, answers, true, shop, site);
    const right = reply({ messages: ["{{size:P1:M}}, lekin {{sizes:P1}}. Inmein se kaunsa chahiye?"] });
    const fixed = await withAi("M size wala order kar do", [order("BDG Hoodie, size M"), right]);
    expect(fixed.bodies[0]).toContain("They want P1 in size M, which it doesn't have");
    expect(fixed.bodies[1]).toContain("P1 has no size M in stock, so don't hand the order over");
    expect(fixed).toMatchObject({ said: expect.stringMatching(/^\*BDG Hoodie\* mein M size abhi khatam hai, lekin S, L aur XL size available hain\./), alert: "" });
    // Also when only the model read an order in it, and it won't change its mind: the rules answer.
    const stubborn = await withAi("M bhej do", [order("BDG Hoodie, size M"), order("BDG Hoodie, size M")]);
    expect(stubborn).toMatchObject({ said: left, alert: "" });
  });
});
