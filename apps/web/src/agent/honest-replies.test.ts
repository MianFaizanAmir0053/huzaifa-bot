import { describe, expect, it } from "vitest";
import type { ProductFact } from "../catalog/facts";
import { withFacts } from "../catalog/facts";
import { card, item, reply, turn } from "./test-chat";
import { tryQuestion } from "./try-question";

// A chat that went wrong, told again with made-up pieces: they ask for fleece shirts with a collar, and the shop's fleece
// ones have a round neck.
const casual = item("aaaaaaaa-1111-4111-8111-111111111111", "Casual Shirt", "casual shirt", ["L", "XL"]);
const rugby = item("bbbbbbbb-1111-4111-8111-111111111111", "Norda Rugby Polo", "rugby shirt", ["M", "L"]);
const norda = item("cccccccc-1111-4111-8111-111111111111", "Norda Sweatshirt", "sweatshirt", ["L", "XL"]);
const zara = item("dddddddd-1111-4111-8111-111111111111", "Zara Sweatshirt", "sweatshirt", ["L"]);
const catalog = [casual, rugby, norda, zara, item("ffffffff-1111-4111-8111-111111111111", "Plain Blue Jeans", "jeans", ["32"])];
const productFacts: ProductFact[] = [{ id: "1", covers: "sweatshirts", fact: "Fleece, round neck", also: [], except: [] }];

const ASK = "fleece ki shirts chahiye large size mein, collar wali ho, brown green ya black shade";
const ask = (text: string, answers?: Response[], history: Parameters<typeof turn>[1] = []) => turn(text, history, answers, false, catalog, undefined, undefined, undefined, { shop: { productFacts } });

describe("a wish the shop's pieces don't have", () => {
  it("is said first by the rules, with the fleece ones and no other shirt", async () => {
    const { said } = await ask(ASK);
    expect(said).toMatch(/^Collar wali abhi nahi hai, ye round neck hain\./);
    expect(said).toContain("Norda Sweatshirt");
    expect(said).not.toContain("Casual Shirt");
    expect(said).not.toContain("Rugby Polo");
    // Nobody wrote their colours down.
    expect(said).toContain("team brown, green ya black check kar ke batayegi");
  });

  it("is told to the model, with what the shop wrote of each piece", async () => {
    const { bodies } = await ask(ASK, [reply({ messages: ["Collar wali nahi hai, ye fleece round neck hain 👇", "Team colours check kar legi: brown, green ya black. Konsi pasand hai?"], show_products: ["P1"] })]);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain("none of the closest pieces has: collar");
    expect(bodies[0]).toContain("SHOP SAYS: Fleece, round neck");
    expect(bodies[0]).toContain("colour=brown, green or black");
  });

  it("is asked of the model once more when it keeps silent, and then said by code", async () => {
    const silent = () => reply({ messages: ["Ji bilkul, collar wali hain! Ye dekhein 👇", "Koi pasand aye?"], show_products: ["P1", "P2"] });
    const { said, bodies } = await ask("fleece shirt collar wali dikhao", [silent(), silent()]);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toContain("they ask for collar");
    expect(said).toMatch(/^Collar wali abhi nahi hai, ye round neck hain\. Ye dekhein 👇/);
    expect(said).not.toMatch(/bilkul|collar wali hain/i);
  });

  it("is said too when they ask for two kinds at once", async () => {
    const { said } = await ask("fleece shirt collar wali aur blue jeans dikhao");
    expect(said).toMatch(/^Collar wali abhi nahi hai/);
    expect(said).toContain("Plain Blue Jeans");
    expect(said).toContain("Sweatshirt");
  });

  it("counts a piece that the reply orders or names without a card", async () => {
    const jeans = item("eeeeeeee-1111-4111-8111-111111111111", "Levi's 511 Jeans", "jeans", ["32"]);
    const both = reply({ messages: ["Ji zaroor! Team isi chat mein confirm karegi."], show_products: ["P1"], handoff: { requested: true, reason: "Wants to order: Norda Sweatshirt, size L; Levi's 511 Jeans, size 32" } });
    const { said, bodies } = await turn("norda sweatshirt L aur levis 511 jeans 32 chahiye", [], [both], false, [norda, jeans], undefined, undefined, undefined, { shop: { productFacts } });
    expect(bodies).toHaveLength(1);
    expect(said).not.toMatch(/abhi nahi hai/);
  });

  it("isn't brought up when a piece has it all", async () => {
    const { said } = await ask("fleece shirt round neck dikhao");
    expect(said).toMatch(/^Ji, ye dekhein/);
    expect(said).toContain("Zara Sweatshirt");
  });
});

describe("a question about the very piece", () => {
  it("is answered by what the shop wrote", async () => {
    const { said, handoffs } = await ask("iska collar hai?", undefined, [card(norda)]);
    expect(said).toContain("Norda Sweatshirt: Fleece, round neck");
    expect(said).not.toContain("Rugby Polo");
    expect(handoffs).toEqual([]);
    expect((await ask("ye fleece hai?", undefined, [card(norda)])).said).toContain("Fleece, round neck");
  });

  it("goes to the team when nobody wrote it down, and the model may not guess", async () => {
    expect((await ask("is mein full sleeves hain?", undefined, [card(norda)])).handoffs).toEqual([expect.stringContaining("its full sleeves")]);
    const guess = () => reply({ messages: ["Ji, full sleeves hain."] });
    const { said } = await ask("is mein full sleeves hain?", [guess(), guess()], [card(norda)]);
    expect(said).not.toContain("Ji, full sleeves hain");
    expect(said).toMatch(/team/i);
  });

  it("is a search when they ask for others", async () => expect((await ask("collar wali dikhao", undefined, [card(norda)])).said).toContain("Rugby Polo"));
});

describe("the test box of /admin/facts", () => {
  const known = withFacts(catalog, productFacts);

  it("shows what is read, what is found and what is missing", () => {
    const tried = tryQuestion(ASK, known);
    expect(tried.read).toEqual([
      { label: "Kind", value: "shirt" },
      { label: "Colours", value: "brown, green or black" },
      { label: "Size", value: "L" },
      { label: "Must be", value: "fleece + collar" },
    ]);
    expect(tried.pieces.map(({ name }) => name).sort()).toEqual(["Norda Sweatshirt", "Zara Sweatshirt"]);
    expect(tried.pieces[0]).toMatchObject({ has: ["fleece", "size L"], hasNot: ["collar"], unknown: ["brown, green or black"], facts: ["Fleece, round neck"] });
    expect(tried.line).toBe("Collar wali abhi nahi hai, ye round neck hain.");
  });

  it("finds nothing in a chat word", () => expect(tryQuestion("salam bhai", known)).toMatchObject({ pieces: [], line: null }));
});
