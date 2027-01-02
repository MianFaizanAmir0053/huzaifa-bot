import { describe, expect, it } from "vitest";
import { browseCatalog, extractFilters, hasProductIntent, hasSizeInStock, hasUnknownSizes, inStockSizes, isInStock, productsNamedIn, searchCatalog, searchEach, separateAsks, namedParts, type CatalogItem } from "./search";

let counter = 0;
function item(partial: Partial<CatalogItem> & Pick<CatalogItem, "name" | "category">): CatalogItem {
  counter += 1;
  return {
    id: `p${counter}`,
    sku: `SKU-${counter}`,
    description: "",
    color: null,
    material: null,
    styleTags: [],
    aliases: [],
    pricePkr: 3000,
    createdAt: `2026-09-${String(counter).padStart(2, "0")}T00:00:00Z`,
    variants: [{ size: "M", normalizedSize: "M", stockQty: 2 }],
    imagePaths: [],
    aiText: "",
    ...partial,
  };
}

const blueShirt = item({ name: "Classic Oxford Shirt", category: "shirt", color: "blue", pricePkr: 2800 });
const redKurta = item({ name: "Ruby Kurta", category: "kurta", color: "red", pricePkr: 3200, variants: [{ size: "S", normalizedSize: "S", stockQty: 1 }, { size: "M", normalizedSize: "M", stockQty: 0 }] });
const greenKurta = item({ name: "Emerald Lawn Kurta", category: "kurta", color: "green", material: "lawn", pricePkr: 4500, aliases: ["lawn kurta"] });
const maroonKameez = item({ name: "Maroon Kameez", category: "kameez", color: "maroon", pricePkr: 2450 });
const blackAbaya = item({ name: "Nida Abaya", category: "abaya", color: "black", variants: [{ size: "L", normalizedSize: "L", stockQty: 0 }] });
const catalog = [blueShirt, redKurta, greenKurta, maroonKameez, blackAbaya];

describe("several colours, a neck and a fabric in one message", () => {
  it("keeps every colour, and reads a neck as one wish", () => {
    expect(extractFilters("round neck shirt brown, green ya black mein")).toEqual({ category: "shirt", color: "brown", moreColors: ["green", "black"], text: "round neck" });
    // Two words for one garment, not a zipper.
    expect(extractFilters("half zipper sweater").category).toBe("sweater");
  });

  it("finds a piece in any of the colours", () => {
    const found = (text: string) => searchCatalog(catalog, extractFilters(text), 5).matches.map(({ product }) => product.name);
    expect(found("kurta black ya green")).toEqual(["Emerald Lawn Kurta"]);
    expect(found("red ya green kurta").sort()).toEqual(["Emerald Lawn Kurta", "Ruby Kurta"]);
  });
});

describe("a size in a message", () => {
  it.each([
    ["H&M hoodie hai?", undefined], ["h and m hoodie", undefined], ["H & M jacket", undefined], ["H&M hoodie L size", "L"], ["M size H&M hoodie", "M"], ["M&S sweater", undefined], ["M&S size hai?", "S"],
    ["S.Oliver shirt", undefined], ["M Artist Polo Shirt", undefined], ["S&Demand cargo", undefined], ["Zara F/S jacket", undefined], ["U.S Polo hai?", undefined], ["M hai is mein?", "M"], ["S aur M dono", "S"], ["size L", "L"],
  ])("%j → %s", (text, size) => {
    expect(extractFilters(text).size).toBe(size);
  });

  it.each([["sizes?", {}], ["which sizes do you have?", {}], ["ye fit aayega?", {}], ["will it fit me?", {}], ["slim fit jeans", { category: "jeans", text: "slim fit" }]])("reads no size or name in %j", (text, filters) => {
    expect(extractFilters(text)).toEqual(filters);
  });

  it("isn't read from a price with a comma", () => {
    expect(extractFilters("3,000 tak hoodie")).toEqual({ category: "hoodie", maxPrice: 3000 });
  });
});

describe("namedParts", () => {
  it("counts the pieces a message names; a size, a price or an address is none", () => {
    const count = (text: string) => namedParts(text).length;
    for (const [text, parts] of [["bdg wali, L", 1], ["zara wali aur bdg wali", 2], ["red aur black", 2], ["hoodie L aur jeans 32", 2], ["ye wali, L size", 0], ["3000 tak, L", 0], ["bdg hoodie, House 12 Street 4 Lahore, 03001234567", 1]] as const) expect(count(text), text).toBe(parts);
  });
});

describe("separateAsks", () => {
  const asks = (text: string) => separateAsks(text).map(({ filters }) => filters);

  it("reads each piece asked for in one message, with its own words and size", () => {
    expect(asks("BDG hoodie aur levis 511 jeans dono chahiye")).toEqual([{ category: "hoodie", text: "bdg" }, { category: "jeans", text: "levis 511" }]);
    expect(asks("hoodie L aur jeans 32")).toMatchObject([{ category: "hoodie", size: "L" }, { category: "jeans", size: "32" }]);
    expect(asks("nike hoodie aur adidas hoodie")).toEqual([{ category: "hoodie", text: "nike" }, { category: "hoodie", text: "adidas" }]);
    expect(asks("hoodie, sweater & t-shirt")).toMatchObject([{ category: "hoodie" }, { category: "sweater" }, { category: "tshirt" }]);
    expect(asks("ہوڈی اور جینز دکھائیں")).toMatchObject([{ category: "hoodie" }, { category: "jeans" }]);
  });

  it("gives what is said once to all of them", () => {
    expect(asks("bachon ki hoodie aur jacket 3000 tak")).toEqual([{ category: "hoodie", text: "kids", maxPrice: 3000 }, { category: "jacket", text: "kids", maxPrice: 3000 }]);
    expect(asks("sweater aur trouser dikhao ladies ke liye").map(({ text }) => text)).toEqual(["ladies", "ladies"]);
    expect(asks("mens hoodie aur ladies sweater").map(({ text }) => text)).toEqual(["mens", "ladies"]);
  });

  it("leaves a message about one piece alone", () => {
    for (const text of ["red aur black hoodie", "kurta shalwar hai?", "H&M hoodie", "shirt with pocket", "jeans jacket", "Salam bhai, hoodie chahiye", "aur dikhao"]) expect(asks(text), text).toEqual([]);
  });
});

describe("extractFilters", () => {
  it("reads colour, garment, size and budget from Roman Urdu", () => {
    expect(extractFilters("Yr apke paas red shirt available ha?")).toEqual({ color: "red", category: "shirt" });
    expect(extractFilters("laal kameez medium mein 3000 tak")).toEqual({ color: "red", category: "shirt", size: "M", maxPrice: 3000 });
    expect(extractFilters("koi kala kurta hai?")).toEqual({ color: "black", category: "kurta" });
    // The colour in a brand's name isn't one they ask for; the one beside it is.
    expect(extractFilters("Green Coast hoodie hai?")).toEqual({ category: "hoodie", text: "green coast" });
    expect(extractFilters("black hawk shorts in blue")).toEqual({ color: "blue", category: "shorts", text: "black hawk" });
  });

  it("reads Urdu script", () => {
    expect(extractFilters("سرخ قمیض چاہیے")).toMatchObject({ color: "red", category: "shirt" });
  });

  it("does not mistake contractions or greetings for product words", () => {
    expect(extractFilters("I'm looking for something")).not.toHaveProperty("size");
    expect(hasProductIntent(extractFilters("Hii brother"))).toBe(false);
    expect(hasProductIntent(extractFilters("Salam bhai kaise ho"))).toBe(false);
    expect(hasProductIntent(extractFilters("Aap kon ho muje call pe baat krni ha"))).toBe(false);
  });

  it("keeps fabric words as free text", () => {
    expect(extractFilters("lawn wala dikhao")).toEqual({ text: "lawn" });
  });
});

describe("searchCatalog", () => {
  it("never passes a wrong colour off as a match (red shirt vs blue shirt)", () => {
    const result = searchCatalog(catalog, { color: "red", category: "shirt" });
    expect(result.matches).toEqual([]);
    // Closest first: right colour in a related garment, and the right garment in a near colour.
    expect(result.alternatives.slice(0, 2).map((hit) => hit.product.id).sort()).toEqual([redKurta.id, maroonKameez.id].sort());
  });

  it("finds an exact match when there is one", () => {
    expect(searchCatalog(catalog, { color: "blue", category: "shirt" }).matches.map((hit) => hit.product.id)).toEqual([blueShirt.id]);
    // "kameez" is the same garment as "shirt".
    expect(searchCatalog(catalog, { color: "maroon", category: "kameez" }).matches.map((hit) => hit.product.id)).toEqual([maroonKameez.id]);
  });

  it("offers pieces without a recorded colour only when none is known to have the one asked for", () => {
    const plain = item({ name: "Export Kurta", category: "kurta", color: null });
    const black = searchCatalog([...catalog, plain], { color: "black", category: "kurta" });
    expect(black.matches.map((hit) => [hit.product.id, hit.color])).toEqual([[plain.id, "unknown"]]);
    expect(searchCatalog([...catalog, plain], { color: "red", category: "kurta" }).matches.map((hit) => hit.product.id)).toEqual([redKurta.id]);
    // A colour alone isn't "anything".
    expect(searchCatalog([...catalog, plain], { color: "purple" }).matches).toEqual([]);
  });

  it("offers close alternatives when nothing matches exactly", () => {
    const result = searchCatalog(catalog, { color: "black", category: "kurta" });
    expect(result.matches).toEqual([]);
    const alternativeIds = result.alternatives.map((hit) => hit.product.id);
    expect(alternativeIds).toContain(greenKurta.id);
    // Out of stock items are not suggested.
    expect(alternativeIds).not.toContain(blackAbaya.id);
  });

  it("treats maroon as near red, not as red", () => {
    const hit = searchCatalog(catalog, { color: "red" }).alternatives.find((entry) => entry.product.id === maroonKameez.id);
    expect(hit?.color).toBe("near");
  });

  it("flags size availability and budget", () => {
    const result = searchCatalog(catalog, { color: "red", size: "M" });
    expect(result.matches[0]?.product.id).toBe(redKurta.id);
    expect(result.matches[0]?.sizeInStock).toBe(false);
    const cheap = searchCatalog(catalog, { category: "shirt", maxPrice: 2500 });
    expect(cheap.matches.map((hit) => hit.product.id)).toEqual([maroonKameez.id]);
  });

  it("matches free text against names, aliases and fabric", () => {
    expect(searchCatalog(catalog, { text: "lawn" }).matches.map((hit) => hit.product.id)).toEqual([greenKurta.id]);
    expect(searchCatalog(catalog, { text: "banana" }).matches).toEqual([]);
  });
});

describe("a real shop's stock", () => {
  const stocked = (name: string, category: string, size: string, stockQty: number) => item({ name, category, variants: [{ size, normalizedSize: size.replace(" ", "").toUpperCase(), stockQty }] });
  const unknown = stocked("Zara Hoodie", "hoodie", "Ask us", 40);
  const large = stocked("BDG Hoodie", "hoodie", "L", 3);
  const small = stocked("Crew Hoodie", "hoodie", "S", 90);
  const jacket = stocked("Alo Jacket", "jacket", "L", 200);
  const jeans = stocked("Levi's 501", "jeans", "32", 9);
  const all = [small, unknown, jacket, large, jeans];
  const names = (text: string) => searchCatalog(all, extractFilters(text)).matches.map((hit) => hit.product.name);

  it("shows the best of every kind asked for in one message, and says which found nothing", () => {
    const both = searchEach(all, separateAsks("hoodie aur jeans dikhao"));
    expect(both.matches.map((hit) => hit.product.name)).toEqual(["Crew Hoodie", "Levi's 501", "Zara Hoodie", "BDG Hoodie"]);
    const one = searchEach(all, separateAsks("BDG hoodie L aur abaya"));
    expect(one.matches.map((hit) => hit.product.name)).toEqual(["BDG Hoodie"]);
    expect(one.kinds?.map(({ asked, result }) => [asked, result.matches.length])).toEqual([["hoodie", 1], ["abaya", 0]]);
  });

  it("knows who a piece is for, and never answers with one for somebody else", () => {
    const casual = stocked("Casual Shirt", "casual shirt", "M", 50);
    const ladies = stocked("Ladies Cardigan Sweater", "sweater", "Ask us", 4);
    const girls = stocked("Girl Sweater", "sweater", "Ask us", 6);
    const kids = stocked("Kids Guess Jeans", "jeans", "Ask us", 5);
    const xuan = stocked("Xuan Sweater", "sweater", "Ask us", 30);
    const everyone = [casual, ladies, girls, kids, xuan, jeans];
    const ask = (text: string) => {
      const { matches, alternatives } = searchCatalog(everyone, extractFilters(text));
      return [matches, alternatives].map((hits) => hits.map((hit) => hit.product.name));
    };
    for (const text of ["ladies sweater", "khawateen ke liye sweater", "خواتین کے سویٹر"]) expect(ask(text)[0], text).toEqual(["Ladies Cardigan Sweater", "Girl Sweater"]);
    // A grown girl may mean either: the girls' one first.
    for (const text of ["girls sweater", "larkiyon ke sweater", "ladkiyon ka sweater", "beti ke liye sweater", "بیٹی کے لیے سویٹر"]) expect(ask(text)[0], text).toEqual(["Girl Sweater", "Ladies Cardigan Sweater"]);
    expect(ask("8 saal ki bachi ke liye sweater")[0]).toEqual(["Girl Sweater"]);
    for (const text of ["kids jeans", "8 saal ke bachay ke liye jeans", "bachi ki jeans", "bachon ki jeans"]) expect(ask(text)[0], text).toEqual(["Kids Guess Jeans"]);
    expect(ask("mardana shirt")[0]).toEqual(["Casual Shirt"]);
    // No shirt is for ladies: other pieces for them, as alternatives.
    expect(ask("ladies shirt hai?")).toEqual([[], ["Ladies Cardigan Sweater", "Girl Sweater"]]);
    // "What's left?" asks for no child.
    expect(extractFilters("kitne bachay hain?").category).toBeUndefined();
  });

  it("puts the piece there is most of first among equally good matches", () => {
    expect(names("hoodie hai?")).toEqual(["Crew Hoodie", "Zara Hoodie", "BDG Hoodie"]);
  });

  it("neither has nor lacks a size that isn't recorded", () => {
    const hits = searchCatalog(all, extractFilters("hoodie L size")).matches;
    expect(hits.map((hit) => [hit.product.name, hit.sizeInStock])).toEqual([["BDG Hoodie", true], ["Zara Hoodie", null]]);
    // The one that doesn't come in it is only the answer when they name it.
    expect(searchCatalog(all, extractFilters("crew hoodie L size")).matches.map((hit) => [hit.product.name, hit.sizeInStock])).toEqual([["Crew Hoodie", false]]);
    expect(inStockSizes(unknown)).toEqual([]);
    expect(isInStock(unknown)).toBe(true);
    expect(hasUnknownSizes({ variants: [{ size: "Ask us", normalizedSize: "ASKUS", stockQty: 0 }] })).toBe(false);
    expect(browseCatalog(all).totalProducts).toBe(5);
  });

  it("tells western garments apart, and offers the others as close ones", () => {
    expect(names("jacket dikhao")).toEqual(["Alo Jacket"]);
    expect(searchCatalog(all, extractFilters("sweater hai?")).alternatives[0]?.category).toBe("near");
    expect(extractFilters("polo shirt")).toEqual({ category: "polo" });
    expect(extractFilters("track suit chahiye")).toEqual({ category: "tracksuit" });
    expect(names("jeans hai?")).toEqual(["Levi's 501"]);
    expect(names("denim")).toEqual(["Levi's 501"]);
  });
});

describe("browseCatalog", () => {
  it("lists in-stock categories and the items there are most of", () => {
    const many = item({ name: "Plain Shirt", category: "shirt", createdAt: "2026-01-01T00:00:00Z", variants: [{ size: "S", normalizedSize: "S", stockQty: 4 }, { size: "M", normalizedSize: "M", stockQty: 5 }] });
    expect(browseCatalog([...catalog, many]).top[0]?.id).toBe(many.id);
    const overview = browseCatalog(catalog);
    expect(overview.categories.map((entry) => entry.name)).not.toContain("abaya");
    // As many pieces of each: the newest first.
    expect(overview.top[0]?.id).toBe(maroonKameez.id);
    expect(browseCatalog(catalog, "kurta").inCategory.map((entry) => entry.id).sort()).toEqual([greenKurta.id, redKurta.id].sort());
  });
});

describe("one colour per design (the bot)", () => {
  const trouser = (sku: string, color: string, createdAt: string) =>
    item({ name: "Cambric Straight Trouser", category: "trousers", color, sku, createdAt, styleGroup: "HZ602" });
  const black = trouser("HZ602-BLA", "Black", "2026-10-03T00:00:00Z");
  const ivory = trouser("HZ602-IVO", "Ivory", "2026-10-02T00:00:00Z");
  const white = trouser("HZ602-WHI", "White", "2026-10-01T00:00:00Z");
  const linen = item({ name: "Linen Wide Pants", category: "trousers", color: "beige", createdAt: "2026-09-30T00:00:00Z" });
  const pants = [white, black, ivory, linen];
  const styleOf = (product: CatalogItem) => product.styleGroup ?? product.id;

  it("keeps the best-fitting colour of each design and lists every colour without it", () => {
    expect(searchCatalog(pants, { category: "trousers" }).matches.map((hit) => hit.product.sku)).toHaveLength(4);
    const asked = searchCatalog(pants, { category: "trousers", color: "white" }, 5, { styleOf });
    expect(asked.matches.map((hit) => hit.product.sku)).toEqual(["HZ602-WHI"]);
    const any = searchCatalog(pants, { category: "trousers" }, 5, { styleOf });
    expect(any.matches).toHaveLength(2);
  });

  it("shows one colour of a design among the most stocked", () => {
    expect(browseCatalog(pants, undefined, 2, { styleOf }).top.map((product) => product.sku)).toEqual(["HZ602-BLA", linen.sku]);
  });
});

describe("productsNamedIn", () => {
  const charcoal = item({ name: "Charcoal Shalwar", category: "shalwar", color: "black", variants: [{ size: "Free Size", normalizedSize: "FREE", stockQty: 0 }] });
  const black = item({ name: "Cambric Straight Trouser", category: "trousers", color: "Black", sku: "HZ602-BLA" });
  const ivory = item({ name: "Cambric Straight Trouser", category: "trousers", color: "Ivory", sku: "HZ602-IVO" });
  const abaya = item({ name: "Abaya", category: "abaya", color: "black" });
  const named = (text: string) => productsNamedIn(text, [charcoal, black, ivory, abaya, ...catalog]).map((product) => `${product.name} (${product.color})`);

  it("finds a product written by its whole name, not by its kind or colour", () => {
    expect(named("Charcoal Shalwar hai?")).toEqual(["Charcoal Shalwar (black)"]);
    expect(named("ruby kurta M size mein hai?")).toEqual(["Ruby Kurta (red)"]);
    expect(named("black shalwar hai?")).toEqual([]);
    expect(named("shalwar dikhao")).toEqual([]);
    expect(named("emerald kurta hai?")).toEqual([]);
  });

  it("counts every colour of a named design, or only the colours the message names", () => {
    expect(named("Cambric Straight Trouser hai?")).toEqual(["Cambric Straight Trouser (Black)", "Cambric Straight Trouser (Ivory)"]);
    expect(named("cambric straight trouser ivory mein mil jayegi?")).toEqual(["Cambric Straight Trouser (Ivory)"]);
  });

  it("never takes a one-word name for that product: it's the kind of item", () => {
    expect(named("abaya dikhao")).toEqual([]);
  });
});

describe("who it is for", () => {
  it.each([
    // "Beta" is also how a shopkeeper is spoken to.
    ["beta hoodie dikhao", { category: "hoodie" }],
    ["mere bete ke liye jeans", { category: "jeans", text: "boys" }], ["8 saal ke liye hoodie", { category: "hoodie", text: "kids" }], ["بیوی کے لیے جیکٹ", { category: "jacket", text: "ladies" }],
    // Not an age.
    ["last 5 years se le raha hoon", {}], ["2 saal se chal raha hai", {}], ["5 saal baad", {}],
    ["ہوڈی ایکس ایل", { category: "hoodie", size: "XL" }],
  ])("%j → %j", (text, filters) => {
    const read = extractFilters(text);
    expect({ category: read.category, size: read.size }).toEqual({ category: undefined, size: undefined, ...Object.fromEntries(Object.entries(filters).filter(([key]) => key !== "text")) });
    for (const word of ("text" in filters ? filters.text : "").split(" ").filter(Boolean)) expect(read.text).toContain(word);
    if (!("text" in filters)) expect(read.text ?? "").not.toMatch(/kids|boys|girls|ladies/);
  });

  const sized = (name: string, size: string, category = "jacket") => item({ name, category, variants: [{ size, normalizedSize: size.toUpperCase(), stockQty: 3 }] });
  const [kids, boys, mens, warm] = [sized("Kids Jacket", "Ask us"), sized("Boys Jacket", "4-5Y"), sized("Zara Jacket", "Ask us"), sized("Gap Jacket", "Ask us")];
  const found = (text: string, options = {}) => searchCatalog([kids!, boys!, mens!, warm!], extractFilters(text), 5, options).matches.map((hit) => hit.product.name);

  it("shows what adults wear before kids' pieces, unless those are asked for", () => {
    expect(found("jacket")).toEqual(["Gap Jacket", "Zara Jacket", "Boys Jacket", "Kids Jacket"]);
    expect(found("kids jacket")).toEqual(["Boys Jacket", "Kids Jacket"]);
    expect(found("jacket", { leansTo: (product: CatalogItem) => product.name.startsWith("Kids") })[0]).toBe("Kids Jacket");
  });

  it("goes by the child's age: what comes in it, then what may, and what doesn't only when nothing else is left", () => {
    const comesIn = (product: CatalogItem) => (product === boys ? false : product === kids ? null : undefined);
    expect(found("kids jacket", { comesIn })).toEqual(["Kids Jacket"]);
    expect(searchCatalog([boys!], extractFilters("kids jacket"), 5, { comesIn }).matches).toMatchObject([{ sizeInStock: false }]);
    expect(found("kids jacket", { comesIn: (product: CatalogItem) => product === boys || null })).toEqual(["Boys Jacket", "Kids Jacket"]);
  });

  it("never takes 1-2 years for 12 years", () => {
    const toddler = item({ name: "Kids Tee", category: "t-shirt", variants: [{ size: "1-2Y", normalizedSize: "12Y", stockQty: 3 }] });
    expect(hasSizeInStock(toddler, "12Y")).toBe(false);
    expect(hasSizeInStock(toddler, "1-2 years")).toBe(true);
    expect(inStockSizes(item({ name: "Kids Tee", category: "t-shirt", variants: ["14Y", "10-12Y", "8Y"].map((size) => ({ size, normalizedSize: size.replace("-", ""), stockQty: 3 })) }))).toEqual(["8Y", "10-12Y", "14Y"]);
  });
});
