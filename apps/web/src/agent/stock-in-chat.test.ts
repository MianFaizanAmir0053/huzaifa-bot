import type { Language } from "@huzaifa/contracts";
import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { bot, card, chat, hoodie, item, jeans, kidsTee, L_MEASURES, order, PICTURE, plainHoodie, reply, said, turn } from "./test-chat";

// Someone wants to buy a piece: the bot looks up itself whether it is in stock and says so in that same reply (stock.ts),
// whatever the model makes of it. What the team still has to look for is the size, where nobody wrote it down. An order
// that says it all is answered by code (order-request.ts); with a question besides, the model or the rules answer that.

const site = "https://huzaifa.pk";
const NOW = "2026-09-28T15:59:30Z";
const bdg = { ...hoodie, sku: "BDG01" };
const cap = item("66666666-6666-4666-8666-666666666666", "NY Cap", "cap", ["Free size"]);
const nike = item("88888888-8888-4888-8888-888888888888", "Nike Hoodie", "hoodie", ["S", "M", "L"]);
const shop = [bdg, kidsTee, jeans, plainHoodie, cap];
const sold = (piece: CatalogItem): CatalogItem => ({ ...piece, variants: piece.variants.map((variant) => ({ ...variant, stockQty: 0 })) });

type More = Parameters<typeof turn>[8] & { history?: Parameters<typeof turn>[1]; answers?: Response[]; catalog?: CatalogItem[] };
const ask = (text: string, { history = [], answers, catalog = shop, ...more }: More = {}) => turn(text, history, answers, true, catalog, site, undefined, undefined, { tillAt: NOW, ...more });
const sawZara = [said("zara hoodie"), card(plainHoodie)];
const sawBdg = [said("bdg hoodie"), card(bdg)];
const COD = ", COD hai?";
const calls = (reason: string, ...messages: string[]) => reply({ messages, handoff: { requested: true, reason } });

describe("an order in words", () => {
  it("hears in the same reply that the piece is in stock, with the size where it is recorded", async () => {
    const byCode = await ask("L order kar dein", { history: sawBdg, answers: [] });
    expect(byCode.said.split("\nIs ke saath ye bhi acha lagega:\n")).toEqual([
      `Aap ki order request mil gayi 👍\n\n*BDG Hoodie* (BDG01)\nSize: L (${L_MEASURES})\nQeemat: Rs 2,500\n✅ L size stock mein hai (abhi check kiya hai)\n\n*Order status*\n✅ Request team ko mil gayi\n⏳ Ab team isi chat mein aap se confirm karegi\n\nRecommended: apna exact chest bhi inches mein bata dein, team usi hisaab se fitting dekh legi.\nKuch badalna ya add karna ho to yahin likh dein.`,
      // No cap with it: it costs as much as the hoodie.
      expect.stringMatching(/^• Levi's 511 Black Jeans – [^•]*$/),
    ]);
    expect(byCode.bodies).toEqual([]);
    expect(byCode.alert).toContain("\nIn stock: 3 in size L\n");
    const recorded = await ask(`L order kar dein${COD}`, { history: sawBdg, answers: [order("BDG Hoodie, size L")] });
    expect(recorded.said).toBe(`Ji zaroor! Team isi chat mein aap se order confirm karegi.\n\n✅ *BDG Hoodie*: L size stock mein hai (abhi check kiya hai).\n\nSize L: ${L_MEASURES}\nRecommended: apna exact chest bhi inches mein bata dein, team usi hisaab se fitting dekh legi.\n*Order status*: request team ke paas hai ✅ confirm hona baqi ⏳`);
    expect(recorded.alert).toContain("\nIn stock: 3 in size L\n");
    const open = await ask(`L order kar dein${COD}`, { history: sawZara, answers: [order("Zara Hoodie, size L (check the size)")] });
    expect(open.said).toContain("order confirm karegi.\n\n✅ *Zara Hoodie* stock mein hai (abhi check kiya hai). Bas L size confirm karna baqi hai.\n\nSize L:");
    expect(open.alert).toContain("\nIn stock: 3\nSizes: not recorded for this piece, please check the shelf\n");
    const oneSize = await ask(`ye order kar dein${COD}`, { history: [said("cap?"), card(cap)], answers: [order("NY Cap")] });
    expect(oneSize.said).toMatch(/\n\n✅ \*NY Cap\* stock mein hai \(abhi check kiya hai\)\.\n/);
  });

  it("hears it without the AI too", async () => {
    const byCode = await ask("zara hoodie L order kar dein");
    expect(byCode.said).toMatch(/\n✅ Ye piece stock mein hai \(abhi check kiya hai\)\n\n\*Order status\*\n✅ Request team ko mil gayi\n⏳ Ab team L size check karegi\n▫️ Phir isi chat mein order confirm karegi\n/);
    const besides = await ask(`zara hoodie L order kar dein${COD}`);
    expect(besides.said).toMatch(/\n✅ \*Zara Hoodie\* stock mein hai \(abhi check kiya hai\)\. Bas L size confirm karna baqi hai\.\n\nSize L: /);
    for (const { alert } of [byCode, besides]) expect(alert).toContain("\nIn stock: 3\n");
  });

  it.each<[Language, string, string]>([
    ["en", "I want to order this one in size L", "✅ This piece is in stock (just checked)\n\n*Order status*\n✅ Our team has your request\n⏳ Next: our team checks size L\n"],
    ["en", "I want to order this one in size L. Do you have COD?", "✅ *Zara Hoodie* is in stock (just checked). Only size L is left to confirm.\n"],
    ["ur", "یہ L سائز میں آرڈر کر دیں", "✅ یہ پیس اسٹاک میں ہے (ابھی چیک کیا ہے)\n\n*آرڈر اسٹیٹس*\n✅ ریکویسٹ ٹیم کو مل گئی\n⏳ اب ٹیم L سائز چیک کرے گی\n"],
  ])("hears it in their language: %s, %s", async (_language, text, line) => {
    expect((await ask(text, { history: sawZara })).said).toContain(`\n${line}`);
  });

  it("is told of a colour that nobody recorded as well", async () => {
    const line = "✅ *Zara Hoodie* stock mein hai (abhi check kiya hai). Bas L size aur colour (black) confirm karna baqi hai.";
    const state = "✅ Ye piece stock mein hai (abhi check kiya hai)\n\n*Order status*\n✅ Request team ko mil gayi\n⏳ Ab team L size aur colour (black) check karegi\n";
    const history = [said("black zara hoodie hai?"), card(plainHoodie)];
    for (const { said: out, alert } of [await ask("black zara hoodie L order kar dein"), await ask("L order kar dein", { history })]) {
      expect(out).toContain(state);
      expect(alert).toContain("Colour asked for: black");
    }
    const later = await ask(`L order kar dein${COD}`, { history, answers: [order("Zara Hoodie, size L")] });
    expect(later.said).toContain(line);
  });

  it("gets a line for each piece, with its own size", async () => {
    const two = await ask("BDG hoodie L aur Zara hoodie M dono order kar dein");
    expect(two.said).toContain("✅ *BDG Hoodie*: L size stock mein hai (abhi check kiya hai).\n✅ *Zara Hoodie* stock mein hai (abhi check kiya hai). Bas M size confirm karna baqi hai.");
    expect(two.alert).toContain("1. BDG Hoodie (BDG01), Rs 2,500, size L, 3 in stock\n2. Zara Hoodie (44444), Rs 2,500, size M, 3 in stock (sizes not recorded, please check the shelf)\n");
    // Nobody can tell which of the two sizes is for which piece.
    const either = await ask("dono order kar dein, L aur M", { history: [said("hoodies dikhao"), card(bdg), card(plainHoodie)] });
    expect(either.said).toContain("✅ *BDG Hoodie* stock mein hai (abhi check kiya hai).\n✅ *Zara Hoodie* stock mein hai (abhi check kiya hai).");
  });

  it("answers for both sizes of one piece, also when one of them is gone", async () => {
    expect((await ask("BDG hoodie L aur M order kar dein")).said).toContain("✅ *BDG Hoodie*: L aur M size stock mein hain (abhi check kiya hai).");
    expect((await ask("levis jeans 32 aur 36 order kar dein")).said).toContain("✅ *Levi's 511 Black Jeans*: 32 size stock mein hai (abhi check kiya hai). 36 size stock mein nahi hai.");
  });

  it("hears how many there are when they want more", async () => {
    const { said: out, alert } = await ask("zara hoodie L 5 piece order kar dein");
    expect(out).toContain("*Zara Hoodie*: sirf 3 piece stock mein hain (abhi check kiya hai). Bas L size confirm karna baqi hai.");
    expect(out).not.toContain("✅ *Zara Hoodie*");
    expect(alert).toContain("\nIn stock: 3\n");
  });

  it("isn't told twice when a tag of the reply says it already, or for a chest they send afterwards", async () => {
    const tagged = await ask(`L order kar dein${COD}`, { history: sawBdg, answers: [calls("Wants to order: BDG Hoodie, size L", "{{size:P1:L}}. Team isi chat mein aap se order confirm karegi.")] });
    expect(tagged.said).toContain("L size available hai");
    expect(tagged.said).not.toContain("✅ *BDG");
    const [ordered, chest] = await chat(["zara hoodie L order kar dein", "42"], shop, site, { tillAt: NOW, teamStays: true });
    expect(ordered!.said).toContain("✅ Ye piece stock mein hai");
    expect(chest!.said).toContain("Aap ka chest: 42 in");
    expect(chest!.said).not.toContain("stock mein");
  });
});

describe("a piece that is sold out", () => {
  const catalog = [sold(bdg), nike, plainHoodie, jeans];

  it("is said to be at once, with pieces like it, and the team isn't called", async () => {
    const byRules = await ask("BDG hoodie L order kar dein", { catalog });
    const byModel = await ask("L order kar dein", { history: sawBdg, catalog, answers: [order("BDG Hoodie, size L"), order("BDG Hoodie, size L")] });
    for (const { said: out, alert, handoffs } of [byRules, byModel]) {
      expect(out).toMatch(/^Sorry, \*BDG Hoodie\* stock mein nahi hai \(abhi check kiya hai\)\.\n[^]*• Nike Hoodie /);
      expect(out).not.toMatch(/team/i);
      expect({ alert, handoffs }).toEqual({ alert: "", handoffs: [] });
    }
    // The model was told, and could have said it itself.
    expect(byModel.bodies[1]).toMatch(/stock: P\d+ is sold out, so don't hand the order over/);
  });

  it("isn't left to the team when they only ask for a size of it", async () => {
    const asks = () => calls("Asks to check size L of BDG Hoodie", "Team L size check kar ke batayegi.");
    const { said: out, alert } = await ask("L available hai?", { history: sawBdg, catalog, answers: [asks(), asks()] });
    expect(out).toMatch(/^\*BDG Hoodie\* abhi stock mein nahi|^Sorry, \*BDG Hoodie\*|\*BDG Hoodie\* sold out|\*BDG Hoodie\*[^\n]*khatam/);
    expect(out).not.toMatch(/team/i);
    expect(alert).toBe("");
  });

  it("isn't asked a size for", async () => {
    const { said: out } = await ask("available hai?", { history: sawBdg, catalog });
    expect(out).not.toMatch(/size pehente|Chest/);
    expect(out).toContain("Kuch aur dikhaun?");
  });

  it("stands next to the one of an order that is left, which goes to the team", async () => {
    const { said: out, alert } = await ask("BDG hoodie L aur Zara hoodie L dono order kar dein", { catalog });
    expect(out).toContain("*BDG Hoodie* stock mein nahi hai (abhi check kiya hai).\n✅ *Zara Hoodie* stock mein hai (abhi check kiya hai). Bas L size confirm karna baqi hai.");
    expect(alert).toContain("Zara Hoodie (44444)");
  });
});

describe("a question whether it is in stock", () => {
  it("is answered from the data, not by the team, however the model puts it", async () => {
    const lazy = () => calls("Asks if Zara Hoodie is available", "Main team se pooch leta hoon. Team stock check kar ke isi chat mein batayegi.");
    const { said: out, alert, handoffs, bodies } = await ask("available hai?", { history: sawZara, answers: [lazy(), lazy()] });
    expect(bodies[1]).toMatch(/stock: by the shop's till P\d+ is in stock right now: say so yourself, and never that the team checks it \(handoff\.requested = false\)/);
    expect(out).toMatch(/\*Zara Hoodie\*[^]*stock mein hai/i);
    // Nobody is called in, so nobody is promised either.
    expect(out).not.toMatch(/stock check|batayegi|pooch/i);
    expect({ alert, handoffs }).toEqual({ alert: "", handoffs: [] });
    // One rewrite is enough when it listens.
    const heard = await ask("available hai?", { history: sawZara, answers: [lazy(), reply({ messages: ["{{sizes:P1}}."] })] });
    expect(heard.said).toContain("*Zara Hoodie* stock mein hai, size team se confirm karna hoga.");
    expect(heard.alert).toBe("");
  });

  it("keeps what else the reply says, and counts when they ask for several", async () => {
    const some = () => calls("Asks if 5 pieces of Zara Hoodie are available", "Ji, ye bohat pasand ki jati hai. Team stock check kar ke batayegi.");
    const { said: out, handoffs } = await ask("5 piece available hain?", { history: sawZara, answers: [some(), some()] });
    expect(out).toMatch(/^\*Zara Hoodie\*: sirf 3 piece stock mein hain \(abhi check kiya hai\)\.\n\nJi, ye bohat pasand ki jati hai\./);
    expect(out).not.toMatch(/batayegi/);
    expect(handoffs).toEqual([]);
    // Without the AI too, or when it says yes to all of them.
    expect((await ask("5 piece available hain?", { history: sawZara })).said).toMatch(/^\*Zara Hoodie\*: sirf 3 piece stock mein hain/);
    expect((await ask("zara hoodie ke 5 piece mil jayenge?", { answers: [reply({ messages: ["Ji bilkul, mil jayenge!"] })] })).said).toMatch(/^\*Zara Hoodie\*: sirf 3 piece stock mein hain/);
    for (const text of ["3 piece mil jayenge?", "5 din mein mil jayegi?"]) expect((await ask(text, { history: sawZara })).said, text).not.toContain("sirf");
  });

  it("still calls the team when that isn't all they ask", async () => {
    const both = () => calls("Asks about the delivery time and availability of Zara Hoodie", "Team stock check kar ke delivery ka time bata degi.");
    const { said: out, handoffs } = await ask("available hai? kitne din mein aayegi?", { history: sawZara, answers: [both(), both()] });
    expect(out).toMatch(/^✅ \*Zara Hoodie\* stock mein hai \(abhi check kiya hai\)\.\n\nTeam delivery ka time bata degi\./);
    expect(handoffs).toEqual(["Asks about the delivery time and availability of Zara Hoodie"]);
  });

  it("leaves only the size to the team, and says first that the piece is there", async () => {
    const { said: out, alert } = await ask("L available hai?", { history: sawZara, answers: [calls("Asks to check size L of Zara Hoodie", "Team L size check kar ke batayegi.")] });
    expect(out).toMatch(/^✅ \*Zara Hoodie\* stock mein hai \(abhi check kiya hai\)\. Bas L size confirm karna baqi hai\.\n\nTeam L size check kar ke batayegi\./);
    expect(alert).toContain("Reason: Asks to check size L of Zara Hoodie");
    expect(alert).toContain("\nIn stock: 3\n");
  });

  it("is understood in their words without the AI", async () => {
    for (const text of ["ye stock mein hai na?", "available hai?"]) {
      const { said: out, alert } = await ask(text, { history: sawZara });
      expect(out, text).toMatch(/\*Zara Hoodie\*[^]*[Ss]tock mein hai/);
      expect(alert, text).toBe("");
    }
  });

  it("stays with the team where the data has no answer: a picture nobody knows, or a colour", async () => {
    const looks = await ask("ye available hai?", { message: PICTURE, answers: [calls("Asks about the piece in their photo", "Team aap ki photo dekh kar batayegi ke ye stock mein hai ya nahi.")] });
    expect(looks.alert).not.toBe("");
    expect(looks.said).not.toContain("✅");
    const colour = await ask("black mein hai?", { history: sawZara, answers: [calls("Asks if Zara Hoodie comes in black", "Team check kar ke batayegi ke ye black mein available hai ya nahi.")] });
    expect(colour.alert).toContain("comes in black");
    expect(colour.said).not.toContain("✅");
  });
});

describe("how sure the bot is", () => {
  const said_ = async (tillAt: string | Error | undefined, text = "zara hoodie L order kar dein") => ask(text, { tillAt });

  it("says that it has just checked only while the till reports", async () => {
    expect((await said_(NOW)).said).toContain("stock mein hai (abhi check kiya hai)\n");
    // Hours of silence while the shop is open, a till that never reported, or a database that doesn't answer.
    for (const tillAt of ["2026-09-28T13:00:00Z", undefined, new Error("rpc down")]) {
      const { said: out } = await said_(tillAt);
      const { said: besides } = await said_(tillAt, `zara hoodie L order kar dein${COD}`);
      expect(out, String(tillAt)).toContain("✅ Ye piece stock mein hai\n");
      expect(besides, String(tillAt)).toContain("✅ *Zara Hoodie* stock mein hai. Bas L size confirm karna baqi hai.");
      expect(out + besides, String(tillAt)).not.toContain("abhi check");
    }
  });

  it("asks the team to look too when the till went quiet", async () => {
    expect((await said_("2026-09-28T13:00:00Z")).alert).toContain("\nCandela hasn't reported for about 3 hours, so please check the stock too.\n");
    for (const tillAt of [NOW, undefined]) expect((await said_(tillAt)).alert).not.toContain("Candela");
  });
});

describe("what the model may not leave open below an order", () => {
  it("that the team first looks whether it is in stock", async () => {
    const { said: out, bodies } = await ask(`L order kar dein${COD}`, { history: sawZara, answers: [calls("Wants to order: Zara Hoodie, size L", "Ji zaroor! Team stock check kar ke isi chat mein aap se order confirm karegi.")] });
    // Cut, not written once more.
    expect(bodies).toHaveLength(1);
    expect(out).toMatch(/^Ji zaroor! Team isi chat mein aap se order confirm karegi\.\n\n✅ \*Zara Hoodie\* stock mein hai/);
    const only = await ask(`L order kar dein${COD}`, { history: sawZara, answers: [calls("Wants to order: Zara Hoodie, size L", "Team stock check kar ke batayegi.")] });
    expect(only.said).not.toContain("stock check");
    expect(only.said).toContain("✅ *Zara Hoodie* stock mein hai");
    expect(only.said).toMatch(/team/i);
  });

  it("in a chat where the team was called already", async () => {
    const besides = (text: string) => turn(text, [...sawZara, said("exchange ho sakta hai?"), bot("Team yahin bata degi.")], [order("Zara Hoodie, size L")], true, shop, site, undefined, "Asks about exchange", { tillAt: NOW });
    expect((await besides(`L order kar dein${COD}`)).said).toContain("✅ *Zara Hoodie* stock mein hai (abhi check kiya hai). Bas L size confirm karna baqi hai.");
    const only = await besides("L order kar dein");
    expect(only.said).toContain("✅ Ye piece stock mein hai (abhi check kiya hai)\n\n*Order status*\n");
    expect(only.alert).toContain("Wants to order: Zara Hoodie, size L");
  });
});
