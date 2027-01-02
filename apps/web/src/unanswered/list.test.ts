import { describe, expect, it } from "vitest";
import { withFacts, type ProductFact } from "../catalog/facts";
import type { CatalogItem } from "../catalog/search";
import { DEFAULT_SHOP_SETTINGS, type ShopSettings } from "../shop/settings";
import { answerTo, factIn, questionsIn, type Ask, type Done } from "./list";
import type { Unanswered } from "./record";

const item = (sku: string, name: string, category: string): CatalogItem => ({
  id: `id-${sku}`, sku, name, category, description: "", color: null, material: null, styleTags: [], aliases: [], pricePkr: 2500,
  createdAt: "2026-12-01T00:00:00Z", variants: [{ size: "M", normalizedSize: "M", stockQty: 3 }], imagePaths: [], aiText: "",
});
const catalog = [item("S1", "Norda Sweatshirt", "sweatshirt"), item("S2", "Zara Sweatshirt", "sweatshirt"), item("H1", "Plain Hoodie", "hoodie")];

const at = (day: number, hour = 12) => new Date(Date.UTC(2026, 11, day, hour)).toISOString();
const ask = (day: number, conversationId: string, ...items: Unanswered[]): Ask => ({ at: at(day), conversationId, words: `message of ${day}`, answer: null, items });
const neck = (...skus: string[]): Unanswered => ({ topic: "neck", want: "collar", skus });
const other = (want: string): Unanswered => ({ topic: "other", want, skus: [] });
const list = (asks: Ask[], { facts = [], shop = {}, done = [] }: { facts?: ProductFact[]; shop?: Partial<ShopSettings>; done?: Done[] } = {}) => questionsIn(asks, withFacts(catalog, facts), { ...DEFAULT_SHOP_SETTINGS, ...shop }, done);
const fact = (more: Partial<ProductFact>): ProductFact => ({ id: "1", covers: "", fact: "Round neck", also: [], except: [], ...more });

describe("the questions", () => {
  it("come with the one that most customers asked first", () => {
    const [first, second] = list([ask(1, "a", neck("S1")), ask(2, "b", neck("S1", "S2")), ask(3, "b", { topic: "fabric", skus: ["H1"] }), ask(4, "b", { topic: "fabric", skus: ["H1"] }), ask(5, "b", { topic: "fabric", skus: ["H1"] })]);
    expect(first).toMatchObject({ key: "neck:sweatshirt", kind: "sweatshirt", customers: 2, asked: 2, lastAt: at(2), place: "facts", wants: [{ want: "collar", asked: 2 }] });
    expect(first!.pieces).toEqual([{ sku: "S1", asked: 2, name: "Norda Sweatshirt" }, { sku: "S2", asked: 1, name: "Zara Sweatshirt" }]);
    expect(first!.asks.map(({ conversationId }) => conversationId)).toEqual(["b", "a"]);
    expect(second).toMatchObject({ key: "fabric:hoodie", customers: 1, asked: 3 });
  });

  it("are one for each kind of piece", () => {
    expect(list([ask(1, "a", neck("S1", "H1"))]).map(({ key }) => key).sort()).toEqual(["neck:hoodie", "neck:sweatshirt"]);
  });

  it("are gone once a fact answers them, and only for the pieces it covers", () => {
    const asks = [ask(1, "a", neck("S1", "S2"))];
    expect(list(asks, { facts: [fact({ covers: "sweatshirts" })] })).toEqual([]);
    expect(list(asks, { facts: [fact({ also: ["S1"] })] })[0]!.pieces.map(({ sku }) => sku)).toEqual(["S2"]);
    expect(list(asks, { facts: [fact({ covers: "sweatshirts", fact: "Fleece" })] })).toHaveLength(1);
  });

  it.each([
    ["hood", "No hood"], ["zip", "Half zip"], ["sleeves", "Full sleeves"], ["fit", "Slim fit"], ["colour", "Black"], ["fabric", "Fleece"],
    ["measurements", "Length 28 inches"], ["wearer", "Men"], ["original", "Original"],
  ] as const)("about the %s are answered by “%s”", (topic, said) => {
    const asks = [ask(1, "a", { topic, skus: ["S1"] })];
    expect(list(asks)).toHaveLength(1);
    expect(list(asks, { facts: [fact({ covers: "sweatshirts", fact: said })] })).toEqual([]);
  });

  it("about the shop are gone once Shop info says it", () => {
    const asks = [ask(1, "a", { topic: "returns", skus: [] }, { topic: "discount", skus: ["S1"] })];
    expect(list(asks).map(({ key, place, pieces }) => ({ key, place, pieces }))).toEqual([{ key: "returns", place: "returns", pieces: [] }, { key: "discount", place: "otherFaq", pieces: [] }]);
    expect(list(asks, { shop: { returns: "Within 7 days.", otherFaq: "Discount: fixed price." } })).toEqual([]);
  });

  it("leave out pieces that the shop no longer has", () => {
    expect(list([ask(1, "a", neck("GONE"))])).toEqual([]);
  });

  it("in the AI's words are one when they ask the same", () => {
    const [first, ...rest] = list([ask(1, "a", other("Asks whether the jacket is waterproof")), ask(2, "b", other("Customer asks if the jackets are waterproof")), ask(3, "c", other("Asks about gift cards"))]);
    expect(first).toMatchObject({ customers: 2, place: "otherFaq", words: "Customer asks if the jackets are waterproof" });
    expect(rest).toHaveLength(1);
  });

  it("that were put away come back when somebody asks again", () => {
    const asks = [ask(1, "a", neck("S1")), ask(2, "b", other("Asks whether the jacket is waterproof"))];
    const [waterproof, collar] = list(asks);
    const done = [waterproof!, collar!].map(({ key }) => ({ key, at: at(3) }));
    expect(list(asks, { done })).toEqual([]);
    expect(list([...asks, ask(4, "c", neck("S1")), ask(5, "c", other("Asks if jackets are waterproof"))], { done }).map(({ customers }) => customers)).toEqual([1, 1]);
  });
});

describe("the team's answer", () => {
  const asked = { at: at(1), conversationId: "a" };
  const wrote = (day: number, text: string, conversationId = "a", hour = 13) => ({ at: at(day, hour), conversationId, text });

  it("is what they wrote in that chat within a day", () => {
    expect(answerTo(asked, [wrote(1, "round neck hain", "a", 14), wrote(1, "Ji sir"), wrote(1, "Nahi", "b")])).toBe("Ji sir round neck hain");
    expect(answerTo(asked, [wrote(3, "round neck hain")])).toBeNull();
    expect(answerTo(asked, [wrote(1, "round neck hain", "a", 11)])).toBeNull();
  });

  it("is never one with a number, an account or a link", () => {
    for (const text of ["Call 0300 0000000", "Account 1234567890123", "https://example.com/a", "mail me: a@example.com"]) expect(answerTo(asked, [wrote(1, text)])).toBeNull();
  });

  it("is offered as the fact it holds", () => {
    expect(factIn("neck", "Ji sir round neck hain")).toBe("Round neck");
    expect(factIn("neck", "collar nahi hai")).toBe("No collar");
    expect(factIn("fabric", "ye fleece hai sir")).toBe("Fleece");
    expect(factIn("colour", "black hai")).toBe("Black");
    expect(factIn("returns", "7 din mein exchange")).toBe("7 din mein exchange");
  });
});
