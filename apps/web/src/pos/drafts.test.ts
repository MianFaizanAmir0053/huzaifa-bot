import { describe, expect, it } from "vitest";
import { planArrivals, planDrafts, type ShopProduct, type TillItem } from "./drafts";

const item = (code: string, name: string, more: Partial<TillItem> = {}): TillItem => ({ code, name, category: "JEANS", quantity: 5, customer_price: 2700, ...more });

// A product that is here, with its sizes and their codes ("34:LE57"; "34" has none).
const product = (sku: string, sizes: string[], more: Partial<ShopProduct> = {}): ShopProduct => ({
  id: `id of ${sku}`,
  sku,
  category: "jeans",
  status: "active",
  product_variants: sizes.map((size) => ({ normalized_size: size.split(":")[0]!, variant_sku: size.split(":")[1] ?? null })),
  ...more,
});

// The plan as short lines: what becomes a draft with which sizes, and which sizes go into a product that is here.
function plan(items: TillItem[], products: ShopProduct[] = [], only?: string) {
  const { products: drafts, sizes, here } = planDrafts(items, products, only);
  const of = (id: string) => sizes.filter((size) => size.product_id === id).map((size) => `${size.size_label}=${size.stock_qty}:${size.variant_sku}`).join(" ");
  const made = new Set(drafts.map((draft) => draft.id));
  return {
    drafts: drafts.map((draft) => `${draft.sku} | ${draft.name} | ${of(draft.id)}`),
    joined: [...new Set(sizes.map((size) => size.product_id))].filter((id) => !made.has(id)).map((id) => `${id} | ${of(id)}`),
    here,
  };
}

describe("planDrafts", () => {
  it("makes a draft of what is in stock and isn't here, with the till's name, price and stock", () => {
    const items = [item("CORT01", "CORTEFIEL RUBGY POLO", { category: "RUBGY", quantity: 73, customer_price: 1750 }), item("GONE1", "GONE JEANS", { quantity: 0 }), item("LE57", "LEVI'S 511 ICEBLUE (34)")];
    const { products: drafts, sizes, here } = planDrafts(items, [product("LE57", ["34:LE57"])]);
    expect(drafts).toEqual([{ id: expect.any(String), sku: "CORT01", name: "Cortefiel Rugby Polo", category: "rubgy", price_pkr: 1750, status: "draft" }]);
    expect(sizes).toEqual([{ product_id: drafts[0]!.id, size_label: "Ask us", normalized_size: "ASKUS", stock_qty: 73, variant_sku: "CORT01" }]);
    expect(here).toEqual([]);
  });

  it("adds only the one that was asked for, also when its last piece was just sold", () => {
    const items = [item("A1", "CARROT JEANS"), item("A2", "SLIM JEANS", { quantity: 0 }), item("A3", "MOM JEANS")];
    expect(plan(items, [], "A2").drafts).toEqual(["A2 | Slim Jeans | Ask us=0:A2"]);
  });

  it("points at the product when the item was added in the meantime", () => {
    expect(plan([item("A1", "CARROT JEANS"), item("A2", "MOM JEANS")], [product("A2", ["ASKUS:A2"])], "A2")).toEqual({ drafts: [], joined: [], here: ["id of A2"] });
  });

  it.each([
    ["LEVI'S 511 GREY", "JEANS", "Levi's 511 Grey Jeans"],
    ["ADIDAS POPCORN TR", "TROUSER", "Adidas Popcorn Trouser"],
    ["DIOR SUEDE LEATHER JKT", "JACKET", "Dior Suede Leather Jacket"],
    ["BOSS SWEAT SHIRT", "SWEAT", "Boss Sweat Shirt"],
    ["LADIES COORD SET", "COORD SET", "Ladies Coord Set"],
    ["STANDARD CLOTH THERMAL", "THERMAL", "Standard Cloth Thermal"],
    ["CALVIN KLEIN O/S BOXER", "BOXER", "Calvin Klein O/S Boxer"],
    ["SPORTS HS JACKET (IMP)", "JACKET", "Sports HS Jacket (IMP)"],
    ["MR BLUE COTTON PANT", "COTTON PANTS", "Mr Blue Cotton Pant"],
    ["MIX TROUSER (WIN)(1)", "TROUSER", "Mix Trouser (Win)(1)"],
    ["", "BELT", "X1 Belt"],
  ])("reads %j in %s as %j", (name, category, expected) => expect(planDrafts([item("X1", name, { category })], []).products[0]!.name).toBe(expected));

  it("files it where the shop has the till's other products of that group", () => {
    const items = [item("S1", "A SWEAT", { category: "SWEAT" }), item("S2", "B SWEAT", { category: "SWEAT" }), item("S3", "C HOODIE", { category: "SWEAT" }), item("NEW1", "D SWEAT", { category: "SWEAT" })];
    const shop = [product("S3", ["M"], { category: "hoodie" }), product("S1", ["M"], { category: "sweatshirt" }), product("S2", ["M"], { category: "sweatshirt" })];
    expect(planDrafts(items, shop).products.map((draft) => draft.category)).toEqual(["sweatshirt"]);
    expect(planDrafts([item("N1", "MIX SENDO", { category: "SENDO" }), item("N2", "BAG", { category: null })], []).products.map((draft) => draft.category)).toEqual(["sendo", ""]);
  });

  it("takes over any number the till may have", () => {
    const items = [item("A1", "A JEANS", { quantity: -3, customer_price: null }), item("A2", "B JEANS", { quantity: 2.5 }), item("A3", "C JEANS", { quantity: 1_000_000 })];
    const stock = (code: string) => planDrafts(items, [], code).sizes[0]!.stock_qty;
    expect([stock("A1"), stock("A2"), stock("A3")]).toEqual([0, 2, 999_999]);
    // Without a price it can't be published, and the till's comes once it has one.
    expect(planDrafts(items, [], "A1").products[0]!.price_pkr).toBe(0);
  });

  describe("a code for each size", () => {
    it.each([
      ["LEVI'S 512 DBLUE (32)", "LEVI'S 512 DBLUE (34)", "Levi's 512 Dark Blue Jeans | 32=5:A1 34=5:A2"],
      ["LEVI'S (40)", "LEVI'S (42)", "Levi's Jeans | 40=5:A1 42=5:A2"],
      ["JACK&JONES HOODIE S", "JACK&JONES HOODIE 2XL", "Jack&Jones Hoodie | S=5:A1 XXL=5:A2"],
      ["MILANO JERSEY TR (M)", "MILANO JERSEY TR (3XL)", "Milano Jersey Trouser | M=5:A1 XXXL=5:A2"],
      ["GUESS 7 Y", "GUESS 18 M", "Kids Guess Jeans | 7Y=5:A1 18 months=5:A2"],
      ["CRUYFF T SHIRT (116) 5-6Y", "CRUYFF T SHIRT (152) 8-9Y", "Kids Cruyff T Shirt | 5-6Y=5:A1 8-9Y=5:A2"],
      ["HOODRICH KID T SHIRT 10-12", "HOODRICH KID T SHIRT 12-13", "Hoodrich Kid T Shirt | 10-12=5:A1 12-13=5:A2"],
    ])("makes one product of %j and %j", (first, second, expected) => {
      expect(plan([item("A2", second), item("A1", first)]).drafts).toEqual([`A1 | ${expected}`]);
    });

    it("keeps another price apart: a product has one", () => {
      expect(plan([item("A1", "HOODIE M"), item("A2", "HOODIE L", { customer_price: 1500 })]).drafts).toEqual(["A1 | Hoodie | M=5:A1", "A2 | Hoodie | L=5:A2"]);
    });

    it("takes a lone (L) for ladies, not for a size", () => {
      expect(plan([item("A1", "CORDUROY PANT (L)")]).drafts).toEqual(["A1 | Corduroy Pant (L) | Ask us=5:A1"]);
      expect(plan([item("A1", "CORDUROY PANT (L)"), item("A2", "CORDUROY PANT (M)", { quantity: 0 })]).drafts).toEqual(["A1 | Corduroy Pant | L=5:A1"]);
    });

    it("doesn't merge two codes with the same size", () => {
      expect(plan([item("A1", "HOODIE M"), item("A2", "HOODIE M")]).drafts).toEqual(["A1 | Hoodie M | Ask us=5:A1", "A2 | Hoodie M | Ask us=5:A2"]);
    });
  });

  describe("a new size of a product that is here", () => {
    const items = [item("LE55", "LEVI'S 511 ICEBLUE (30)"), item("LE56", "LEVI'S 511 ICEBLUE (32)"), item("LE57", "LEVI'S 511 ICEBLUE (34)")];
    it("goes into that product", () => {
      expect(plan(items, [product("LE57", ["34:LE57"])])).toEqual({ drafts: [], joined: ["id of LE57 | 30=5:LE55 32=5:LE56"], here: [] });
      expect(plan(items, [product("LE57", ["34:LE57"], { status: "draft" })], "LE56").joined).toEqual(["id of LE57 | 32=5:LE56"]);
    });
    it("gets its code when the size was typed in without one", () => {
      expect(plan(items, [product("LE57", ["34:LE57", "30", "32:OTHER"])])).toEqual({ drafts: ["LE56 | Levi's 511 Ice Blue Jeans | 32=5:LE56"], joined: ["id of LE57 | 30=5:LE55"], here: [] });
    });
    it("comes back when it was removed, also as the size that gave the product its code", () => {
      expect(plan(items, [product("LE55", ["32:LE56", "34:LE57"])])).toEqual({ drafts: [], joined: ["id of LE55 | 30=5:LE55"], here: [] });
    });
    it.each([
      ["was put away", product("LE57", ["34:LE57"], { status: "archived" })],
      ["has no known size", product("LE57", ["ASKUS:LE57"])],
    ])("becomes a draft of its own when the product %s", (_, shop) => {
      expect(plan(items, [shop])).toEqual({ drafts: ["LE55 | Levi's 511 Ice Blue Jeans | 30=5:LE55 32=5:LE56"], joined: [], here: [] });
    });
  });

  it("gives a product without sizes its first ones: made by hand, or left behind when adding was cut off", () => {
    const items = [item("A1", "HOODIE M"), item("A2", "HOODIE L"), item("B1", "CARROT JEANS")];
    expect(plan(items, [product("A1", []), product("B1", [])])).toEqual({ drafts: [], joined: ["id of A1 | M=5:A1 L=5:A2", "id of B1 | Ask us=5:B1"], here: [] });
  });

  it("points at a product with this code whose sizes were given other codes, and leaves it alone", () => {
    expect(plan([item("A1", "CARROT JEANS"), item("A2", "MOM JEANS")], [product("A1", ["M:X1", "L:X2"])])).toEqual({ drafts: ["A2 | Mom Jeans | Ask us=5:A2"], joined: [], here: ["id of A1"] });
  });
});

describe("planArrivals", () => {
  // What goes on sale by itself, and the sizes that are saved for it or for a product that is here.
  const arrivals = (items: TillItem[], shop: ShopProduct[] = []) => {
    const { products, sizes } = planArrivals(items, shop);
    return {
      products: products.map(({ sku, name, category, price_pkr: price, status }) => [sku, name, category, price, status].join(" | ")),
      sizes: sizes.map((size) => `${size.size_label}=${size.stock_qty}:${size.variant_sku}`),
    };
  };
  const nothing = { products: [], sizes: [] };

  it("puts what is new and in stock on sale, with the till's name, price and stock", () => {
    const items = [item("A1", "CARROT JEANS"), item("A2", "MOM JEANS", { quantity: 0 }), item("A3", "SLIM JEANS")];
    expect(arrivals(items, [product("A3", ["ASKUS:A3"])])).toEqual({ products: ["A1 | Carrot Jeans | jeans | 2700 | active"], sizes: ["Ask us=5:A1"] });
  });

  it("makes one product of the codes for its sizes, and puts a new size into the product that is here", () => {
    const items = [item("LE55", "LEVI'S 511 ICEBLUE (30)"), item("LE56", "LEVI'S 511 ICEBLUE (32)")];
    expect(arrivals(items)).toEqual({ products: ["LE55 | Levi's 511 Ice Blue Jeans | jeans | 2700 | active"], sizes: ["30=5:LE55", "32=5:LE56"] });
    expect(arrivals(items, [product("LE55", ["30:LE55"])])).toEqual({ products: [], sizes: ["32=5:LE56"] });
  });

  it("leaves what has no name or no price in the till to a person", () => {
    expect(arrivals([item("A1", ""), item("A2", "MOM JEANS", { customer_price: null })])).toEqual(nothing);
  });

  it("keeps away what was archived, with its sizes or without", () => {
    const shop = [product("A1", ["ASKUS:A1"], { status: "archived" }), product("A2", [], { status: "archived" })];
    expect(arrivals([item("A1", "CARROT JEANS"), item("A2", "MOM JEANS")], shop)).toEqual(nothing);
  });

  it("finishes a product on sale that was left without sizes, but not a draft that somebody is making", () => {
    const items = [item("A1", "CARROT JEANS")];
    expect(arrivals(items, [product("A1", [])])).toEqual({ products: [], sizes: ["Ask us=5:A1"] });
    expect(arrivals(items, [product("A1", [], { status: "draft" })])).toEqual(nothing);
  });

  it("files what has no group in the till by the first kind of clothing in its name", () => {
    const shop = [product("H1", ["M"], { category: "hoodie" }), product("F1", ["M"], { category: "fleece" }), product("S1", ["M"], { category: "sweatshirt" })];
    // The only other one without a group: what it is says nothing about the next.
    const known = [item("S1", "PLAIN SWEAT", { category: "SWEAT" }), item("F1", "SOFT FLEECE", { category: null })];
    const categoryOf = (name: string) => planArrivals([...known, item("N1", name, { category: null })], shop).products[0]!.category;
    expect(["MIX HOODIE /ZIPPER/SWEAT", "WARM SWEAT", "RED FLEECE", "GIFT BAG"].map(categoryOf)).toEqual(["hoodie", "sweatshirt", "fleece", "other"]);
  });
});
