import { describe, expect, it } from "vitest";
import { item } from "../agent/test-chat";
import { coveredBy, MAX_FACTS, ProductFactsSchema, readFact, withFacts, type ProductFact } from "./facts";
import { searchCatalog } from "./search";
import { isOfFabric, looksOf } from "./words";

const id = (n: number) => `${n}`.repeat(8) + "-1111-4111-8111-111111111111";
const plain = item(id(1), "Norda Sweatshirt", "sweatshirt", ["L"]);
const zara = item(id(2), "Zara Sweatshirt", "sweatshirt", ["M"]);
const collared = item(id(3), "Norda Sweat Collar Style", "sweatshirt", ["L"]);
const hoodie = item(id(4), "Zara Hoodie", "hoodie", ["L"]);
const unnamed = item(id(5), "Casual Shirt", "casual shirt", ["L"]);
const items = [plain, zara, collared, hoodie, unnamed];

const line = (covers: string, fact: string, more: Partial<ProductFact> = {}): ProductFact => ({ id: `${covers} ${fact}`.slice(0, 40), covers, fact, also: [], except: [], ...more });
const names = (covers: string, more: Partial<ProductFact> = {}) => coveredBy(items, { covers, ...more }).pieces.map(({ name }) => name);
const factsOf = (lines: ProductFact[]) => Object.fromEntries(withFacts(items, lines).map(({ name, facts }) => [name, facts]));

describe("which pieces a line covers", () => {
  it("takes a kind, a brand of a kind, and several groups", () => {
    expect(names("sweatshirts")).toEqual(["Norda Sweatshirt", "Zara Sweatshirt", "Norda Sweat Collar Style"]);
    expect(names("zara sweatshirts")).toEqual(["Zara Sweatshirt"]);
    expect(names("zara sweatshirts, hoodies")).toEqual(["Zara Sweatshirt", "Zara Hoodie"]);
    expect(names("All our hoodies")).toEqual(["Zara Hoodie"]);
  });

  it("adds and leaves out single pieces by their code", () => {
    expect(names("sweatshirts", { except: [collared.sku.toLowerCase()] })).toEqual(["Norda Sweatshirt", "Zara Sweatshirt"]);
    expect(names("", { also: [unnamed.sku] })).toEqual(["Casual Shirt"]);
  });

  it("says which group has none, and why", () => {
    expect(coveredBy(items, { covers: "fleece shirts, hoodies" })).toMatchObject({ pieces: [hoodie], none: [{ group: "fleece shirts", word: "fleece" }] });
  });

  it("never guesses at a typo", () => expect(names("nodra")).toEqual([]));

  it("covers nothing with words that name no piece", () => expect(names("all, our")).toEqual([]));
});

describe("the pieces with their facts", () => {
  it("gives a whole group a fact, also a piece that comes in later", () => {
    const lines = [line("sweatshirts", "Fleece, round neck")];
    expect(factsOf(lines)).toMatchObject({ "Norda Sweatshirt": ["Fleece, round neck"], "Zara Hoodie": undefined });
    const fresh = item(id(6), "Pull Sweatshirt", "sweatshirt", ["S"]);
    expect(withFacts([...items, fresh], lines).at(-1)!.facts).toEqual(["Fleece, round neck"]);
  });

  it("believes a piece's own name before a line about many", () => {
    const [, , piece] = withFacts(items, [line("sweatshirts", "Fleece, round neck, no collar")]);
    expect(piece!.facts).toEqual(["Fleece"]);
    expect(looksOf(piece!).has.has("collar")).toBe(true);
  });

  it("believes a line about one piece before its name, and a narrow line before a wide one", () => {
    expect(factsOf([line("", "Round neck", { also: [collared.sku] })])["Norda Sweat Collar Style"]).toEqual(["Round neck"]);
    expect(factsOf([line("sweatshirts", "Fleece, round neck"), line("zara sweatshirts", "Cotton, V neck")])["Zara Sweatshirt"]).toEqual(["Cotton, V neck"]);
  });

  it("leaves the catalog as it is without lines", () => {
    expect(withFacts(items, [])).toBe(items);
    expect(withFacts(items, [line("kurta", "Lawn")])).toBe(items);
  });

  it("lets the search find them", () => {
    const known = withFacts(items, [line("sweatshirts", "Fleece, round neck")]);
    // "Shirt" is what many call a sweatshirt.
    const found = searchCatalog(known, { category: "shirt", text: "fleece" }, 5).matches.map(({ product }) => product.name);
    expect(found).toEqual(expect.arrayContaining(["Norda Sweatshirt", "Zara Sweatshirt"]));
    expect(found).not.toContain("Casual Shirt");
    expect(known.map((piece) => isOfFabric(piece, "fleece"))).toEqual([true, true, true, undefined, undefined]);
  });
});

describe("lines as they're kept", () => {
  it("drops a broken line and keeps the others", () => {
    const good = { id: "a", covers: "hoodies", fact: "Fleece" };
    expect(ProductFactsSchema.parse([good, { id: "b" }, "x", null])).toEqual([{ ...good, also: [], except: [] }]);
    expect(ProductFactsSchema.parse(undefined)).toEqual([]);
    expect(ProductFactsSchema.parse("nonsense")).toEqual([]);
    expect(ProductFactsSchema.parse(Array.from({ length: MAX_FACTS + 5 }, (_, n) => ({ ...good, id: `${n}` })))).toHaveLength(MAX_FACTS);
  });

  it("tells what can be searched in a line", () => {
    const { looks, fabrics, colours } = readFact("Fleece, round neck, no collar");
    expect([[...looks.has], [...looks.hasNot], fabrics, colours]).toEqual([["roundneck"], ["collar"], ["fleece"], []]);
    expect(readFact("Made for the winter").fabrics).toEqual([]);
  });
});
