import { describe, expect, it } from "vitest";
import { historyFromMessages } from "./memory";
import { chartToPickFrom, chestInvite, measuresOf, sizeGuideText } from "./size-chart";
import { ASK, bot, card, CHART, chat, CHEST_INVITE, GUIDE, hoodie, item, jeans, kidsTee, L_MEASURES, order, plainHoodie, reply, said, turn } from "./test-chat";

// The size chart in the chat: below the question for the size, once, and its measurements with the order.

const trouser = item("66666666-6666-4666-8666-666666666666", "Closure Trouser", "trouser", ["S", "M", "L"]);
const shop = [hoodie, plainHoodie, jeans, trouser, kidsTee];
const rules = (text: string, history = [said("hoodie hai?"), card(hoodie)]) => turn(text, history, undefined, true, shop);

describe("the chart to pick a size from", () => {
  it("is the one for the piece, in the customer's language, and only while it isn't in the chat yet", () => {
    expect(chartToPickFrom(hoodie, GUIDE, "roman_ur", [ASK])).toBe(CHART);
    expect(chartToPickFrom(hoodie, GUIDE, "en", [])).toMatch(/^Pick your size from this chart \(inches\):\n```Size {2}Chest {2}Waist {2}Sleeve\n/);
    expect(chartToPickFrom(hoodie, GUIDE, "ur", [])).toMatch(/^اس چارٹ سے[^]*اپنا سینہ بھی/);
    // It says that the exact chest is welcome too.
    for (const language of ["en", "roman_ur", "ur"] as const) {
      const chart = chartToPickFrom(hoodie, GUIDE, language, [])!;
      expect(chart.split("\n").at(-1), language).toContain('"L, chest 42"');
      expect(historyFromMessages([bot(`${ASK}\n\n${chart}`)])[0]!.text, language).toBe(`${ASK}\n\n[size chart]`);
      expect(chestInvite(language, [chart])).toBeNull();
      expect(chestInvite(language, [chestInvite(language, [ASK])!])).toBeNull();
    }
    expect(chartToPickFrom(hoodie, GUIDE, "en", [`Kaunsa size?\n\n${CHART}`])).toBeNull();
    // Trousers go by the waist, which is a chart of its own.
    expect(chartToPickFrom(trouser, GUIDE, "en", [CHART])).toBe("Pick your size from this chart (inches):\n```Size  Waist\nXS    26-28\nS     28-31\nM     32-34\nL     35-37\nXL    38-40\nXXL   41-44```");
    for (const product of [jeans, kidsTee]) expect(chartToPickFrom(product, GUIDE, "en", []), product.name).toBeNull();
  });

  it("is the whole guide when they ask for it, with what isn't a table as the shop wrote it", () => {
    const table = CHART.slice(CHART.indexOf("`"), CHART.lastIndexOf("`") + 1);
    expect(sizeGuideText(`${GUIDE}\n\nMeasure over a t-shirt.`, "en")).toBe(`Shirts, t-shirts, hoodies and jackets (body measurements)\n${table}\nMeasure over a t-shirt.\nAll in inches.`);
    expect(sizeGuideText("All our kurtas are true to size.", "en")).toBe("All our kurtas are true to size.");
  });

  it("is only the chart of the pieces they ask about, when those have one", () => {
    const guide = "Shirts\nM: chest 38-40 in\nL: chest 41-43 in\n\nTrousers\nM: waist 32-34 in\nL: waist 35-37 in";
    expect(sizeGuideText(guide, "en", [hoodie, jeans])).toBe("Shirts\n```Size  Chest\nM     38-40\nL     41-43```\nAll in inches.");
    expect(sizeGuideText(guide, "en", [trouser])).toBe("Trousers\n```Size  Waist\nM     32-34\nL     35-37```\nAll in inches.");
    for (const pieces of [[], [jeans], [hoodie, trouser]]) expect(sizeGuideText(guide, "en", pieces)).toMatch(/Chest[^]*Waist/);
  });

  it("reads as [size chart] to the model", () => {
    expect(historyFromMessages([bot(`${ASK}\n\n${CHART}`)])[0]!.text).toBe(`${ASK}\n\n[size chart]`);
    expect(historyFromMessages([bot(sizeGuideText(GUIDE, "roman_ur"))])[0]!.text).toBe("Shirts, t-shirts, hoodies and jackets (body measurements)\n[size chart]\nSab inches mein.");
  });

  it("says nothing of a size that is its own measurement", () => {
    expect(measuresOf({ label: "36", value: "36", state: "in", measures: [{ name: "Waist", inches: "36" }] })).toBe("");
    expect(measuresOf({ label: "XXXL", value: "XXXL", state: "in", measures: [] })).toBe("");
    expect(measuresOf({ label: "M", value: "M", state: "in", measures: [{ name: "Waist", inches: "32-34" }] })).toBe("waist 32-34 in");
  });
});

describe("in the chat", () => {
  it("stands below the question the first time, also below a list of pieces, and never again", async () => {
    const [first, second, third] = await chat(["hoodie hai?", "aur dikhao", "ye order kar dein"], shop);
    expect(first!.said).toMatch(/1\. \*[^]*chest inches mein bata dein\.\n\nIs chart se/);
    expect(first!.said.endsWith(CHART)).toBe(true);
    for (const later of [second!, third!]) expect(later.said).not.toContain("```");
  });

  it("goes with the model's own question, and the model knows it does", async () => {
    const { said: out, bodies } = await turn("bdg hoodie hai?", [], [reply({ messages: ["Ji, *BDG Hoodie* available hai.", "Aapka size kya hai?"], show_products: ["P1"] })], true, shop);
    expect(out).toMatch(/\*BDG Hoodie\*[^]*Aapka size kya hai\?\n\nIs chart se/);
    expect(bodies[0]).toContain("The size chart goes out by itself below that question the first time");
  });

  it("stays away when they said their size, for jeans by number, for a child, and without a question", async () => {
    const asks = () => [reply({ messages: ["Ji, kaunsa size chahiye?"] })];
    expect((await turn("mera size L hai, hoodie hai?", [], undefined, true, shop)).said).not.toContain("```");
    expect((await turn("chest 42 hai, bdg hoodie hai?", [], asks(), true, shop)).said).not.toContain("```");
    expect((await turn("ye chahiye", [said("jeans?"), card(jeans)], asks(), true, shop)).said).not.toContain("```");
    expect((await turn("ye chahiye", [said("bachon ki shirt?"), card(kidsTee)], asks(), true, shop)).said).not.toContain("```");
    expect((await rules("nahi chahiye")).said).not.toContain("```");
    expect((await turn("ye chahiye", [said("hoodie?"), card(hoodie)], asks(), false, shop)).said).not.toContain("```");
  });

  it("gives a trouser's size by the waist", async () => {
    expect((await turn("ye chahiye", [said("trouser?"), card(trouser)], [reply({ messages: ["Ji, kaunsa size chahiye?"] })], true, shop)).said).toMatch(/kaunsa size chahiye\?\n\nIs chart se[^]*Size {2}Waist\n/);
  });
});

describe("the measurements of the size they picked", () => {
  it("go to the team and are read back to the customer", async () => {
    const asked = await rules("ye order kar dein");
    expect(asked.said.endsWith(CHART)).toBe(true);
    expect(asked.alert).toBe("");
    const picked = await rules("L", [said("hoodie hai?"), card(hoodie), said("ye order kar dein"), ...asked.sent]);
    expect(picked.alert).toContain(`Product: BDG Hoodie (11111), Rs 2,500\nSize: L (${L_MEASURES})\n`);
    expect(picked.said).toMatch(new RegExp(`^Aap ki order request mil gayi 👍\\n\\n\\*BDG Hoodie\\* \\(11111\\)\\nSize: L \\(${L_MEASURES}\\)\\n`));
    // Below the model's answer or that of the rules, when there is something else to say.
    const besides = await rules("L, COD hai?", [said("hoodie hai?"), card(hoodie), said("ye order kar dein"), ...asked.sent]);
    expect(besides.said).toContain(`✅ *BDG Hoodie*: L size stock mein hai.\n\nSize L: ${L_MEASURES}\n`);
    expect((await rules("chest 42 hai", [said("hoodie hai?"), card(hoodie), said("ye order kar dein"), ...asked.sent])).alert).toContain(`Size: L (${L_MEASURES})\nIn stock: 3 in size L\nTheir chest: 42 in\n`);
  });

  it("come with one request for the exact chest, when the chart didn't make it already", async () => {
    const history = [said("mera size L hai, hoodie hai?"), card(hoodie)];
    const ordered = await rules("ye order kar dein", history);
    expect(ordered.said).toContain(`\nSize: L (${L_MEASURES})\n`);
    expect(ordered.said.match(/exact chest/g)).toHaveLength(1);
    expect(ordered.said).toContain(`\n\n${CHEST_INVITE}\nKuch badalna`);
    const besides = await rules("ye order kar dein, COD hai?", history);
    expect(besides.said).toContain(`Size L: ${L_MEASURES}\n${CHEST_INVITE}\n`);
    // The order is with the team already. A bare number is the chest now.
    expect(ordered.alert).toContain("Size: L (");
    const after = await turn("44", [...history, said("ye order kar dein"), ...ordered.sent], [reply({ messages: ["Ji, note kar liya."] })], true, shop, undefined, undefined, ordered.handoffs[0]);
    expect(after.bodies[0]).toContain("they named size L, but for their chest (44 in) the chart says XL");
    // Known already, no chart for it, or for a child.
    expect((await rules("ye order kar dein", [said("chest 42 hai, hoodie hai?"), card(hoodie)])).said).not.toContain("exact chest");
    expect((await turn("32 order kar dein", [said("jeans?"), card(jeans)], [order("Levi's 511 Black Jeans, size 32")], true, shop)).said).not.toContain("exact chest");
    expect((await turn("L order kar dein", [said("trouser?"), card(trouser)], [order("Closure Trouser, size L")], true, shop)).said).not.toContain("exact chest");
    expect((await turn("8 saal, order kar dein", [said("bachon ki shirt?"), card(kidsTee)], [order("Kids Off White T Shirt, size 8Y")], true, shop)).said).not.toContain("exact chest");
  });

  it("come back with their own chest once they gave it, and a reason in tags reads as words", async () => {
    const asked = [said("hoodie order karna hai"), card(hoodie), bot(ASK)];
    expect((await rules("L, chest 42", asked)).said).toContain(`Size: L (${L_MEASURES})\nAap ka chest: 42 in\n`);
    const { said: out, alert } = await turn("L, chest 42, COD hai?", asked, [order("{{product: BDG Hoodie}}, size {{size:P1:L}}")], true, shop);
    expect(out).toContain(`Size L: ${L_MEASURES}\nAap ka chest: 42 in\n`);
    expect(alert).toContain("Reason: Wants to order: BDG Hoodie, size L\n");
    expect(alert).toContain("Their chest: 42 in\n");
  });

  it("name the chart's size too when their chest gives another one", async () => {
    const { alert } = await rules("M order kar dein", [said("chest 42 hai, hoodie hai?"), card(hoodie)]);
    expect(alert).toContain("Size: M (chest 38-40 in, waist 32-34 in, sleeve 33-34 in)\nIn stock: 3 in size M\nTheir chest: 42 in (size L by the chart)\n");
  });

  it("follow the size the order names, not one they said before", async () => {
    const history = [said("mera size L hai, hoodie hai?"), card(hoodie)];
    const { said: out, alert } = await turn("ye M mein kar dein, bhai ke liye", history, [order("BDG Hoodie, size M")], true, shop);
    expect(alert).toContain("Wants to order: BDG Hoodie, size M\nProduct: BDG Hoodie (11111), Rs 2,500\nSize: M (chest 38-40 in, waist 32-34 in, sleeve 33-34 in)\n");
    expect(out).toContain("Size M: chest 38-40 in");
    expect(`${out}${alert}`).not.toContain("41-43");
  });

  it("are left out where the size says it all, or nobody wrote them down", async () => {
    const denim = await turn("32 order kar dein", [said("jeans?"), card(jeans)], [order("Levi's 511 Black Jeans, size 32")], true, shop);
    expect(denim.alert).toMatch(/Product: Levi's 511 Black Jeans .*\nIn stock: 3 in size 32\nMessage:/);
    expect(denim.said).not.toMatch(/Size 32:/);
    const none = await turn("L order kar dein", [said("hoodie?"), card(hoodie)], undefined, false, shop);
    expect(none.alert).toMatch(/Wants to order: BDG Hoodie, size L\nProduct: BDG Hoodie .*\nIn stock: 3 in size L\nMessage:/);
    expect(none.said).toContain("\nSize: L\n");
  });
});
