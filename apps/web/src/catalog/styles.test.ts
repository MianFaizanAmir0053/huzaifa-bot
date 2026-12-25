import { describe, expect, it } from "vitest";
import type { CatalogItem } from "./search";
import { onePerStyle, productLabel, skuStem, styleIndex } from "./styles";

const item = (sku: string, over: Partial<CatalogItem> = {}): CatalogItem => ({
  id: `id-${sku}`,
  sku,
  name: "Cambric Straight Trouser",
  description: "",
  category: "trousers",
  color: null,
  material: "cambric",
  styleTags: [],
  aliases: [],
  pricePkr: 2_450,
  createdAt: "2026-11-01T00:00:00Z",
  variants: [{ size: "M", normalizedSize: "M", stockQty: 2 }],
  imagePaths: [],
  aiText: "",
  ...over,
});
const soldOut = [{ size: "M", normalizedSize: "M", stockQty: 0 }];

const black = item("HZ602-BLA", { color: "Black" });
const ivory = item("HZ602-IVO", { color: "Ivory" });
const white = item("HZ602-WHI", { color: "White" });

describe("product labels", () => {
  it("adds the colour when the name doesn't say it, like the website's chat text", () => {
    expect(productLabel(black)).toBe("Cambric Straight Trouser (Black)");
    expect(productLabel({ name: "Maroon Nida Abaya", color: "maroon" })).toBe("Maroon Nida Abaya");
    expect(productLabel({ name: " Silk Kurta ", color: null })).toBe("Silk Kurta");
    expect(productLabel({ name: "Silk Kurta", color: "  " })).toBe("Silk Kurta");
  });
});

describe("colours of one design", () => {
  it("reads a colour code at the end of the product code", () => {
    expect(skuStem("HZ602-BLA")).toBe("HZ602");
    expect(skuStem("hz602_ivory")).toBe("HZ602");
    expect(skuStem("LV-511")).toBeUndefined();
    expect(skuStem("SUIT-RED")).toBeUndefined();
    expect(skuStem("K-12")).toBeUndefined();
  });

  it("groups by code, even when the names differ", () => {
    const renamed = item("HZ602-OLV", { name: "Cambric Trouser", color: "Olive" });
    const styles = styleIndex([black, ivory, white, renamed]);
    expect(new Set([black, ivory, white, renamed].map((product) => styles.styleOf(product))).size).toBe(1);
  });

  it("never groups by the name alone: a generic name is shared by different designs", () => {
    // The review's case: three different suits, each in its own colour, with plain item numbers for codes.
    const suits = ["2001", "2003", "2007"].map((sku, n) => item(sku, { name: "Embroidered Lawn Suit", category: "lawn suit", color: ["Pink", "Blue", "Green"][n]! }));
    const suitStyles = styleIndex(suits);
    expect(new Set(suits.map((product) => suitStyles.styleOf(product))).size).toBe(3);
    const maroon = item("1001", { name: "Booti Kurta", category: "kurta", color: "Maroon" });
    const teal = item("1002", { name: "Booti Kurta Teal", category: "kurta", color: "Teal" });
    const apart = styleIndex([maroon, teal]);
    expect(apart.styleOf(maroon)).not.toBe(apart.styleOf(teal));
    expect(apart.otherColours(maroon)).toEqual([]);
    // The owner's colour group says they are one design.
    const [maroonGrouped, tealGrouped] = [maroon, teal].map((product) => ({ ...product, styleGroup: "BOOTI" }));
    const together = styleIndex([maroonGrouped!, tealGrouped!]);
    expect(together.styleOf(maroonGrouped!)).toBe(together.styleOf(tealGrouped!));
  });

  it("doesn't group by a name that several designs share", () => {
    const suit = (sku: string, color: string | null, category = "suit") => item(sku, { name: "Lawn Suit", category, color });
    const distinct = (list: CatalogItem[]) => new Set(list.map((product) => styleIndex(list).styleOf(product))).size;
    // The same colour twice: a generic name, not one design.
    expect(distinct([suit("2001", "Pink"), suit("2002", "pink"), suit("2003", "Blue")])).toBe(3);
    // Different design codes say so too.
    expect(distinct([suit("HZ205-BLU", "Blue"), suit("HZ101-PNK", "Pink"), suit("2009", "Green")])).toBe(3);
    // Without a colour, or in another category, nothing tells them apart as colours.
    expect(distinct([suit("2001", "Pink"), suit("2004", null)])).toBe(2);
    expect(distinct([suit("2001", "Pink"), suit("2005", "Green", "kids")])).toBe(2);
  });

  it("follows the owner's colour group, and links designs through any shared sign", () => {
    const kurta = item("SK-1", { name: "Silk Kurta", category: "kurta", color: "Gold", styleGroup: "SILK" });
    const set = item("SK-2", { name: "Silk Kurta Set", category: "kurta set", color: "Rust", styleGroup: "silk" });
    const coded = item("SK9-GRN", { name: "Silk Set", category: "kurta set", color: "Green", styleGroup: null });
    const codedTwin = item("SK9-RED", { name: "Silk Set Red", category: "kurta set", color: "Red", styleGroup: "SILK" });
    const styles = styleIndex([kurta, set, coded, codedTwin]);
    expect(new Set([kurta, set, coded, codedTwin].map((product) => styles.styleOf(product))).size).toBe(1);
  });

  it("names the other colours in stock, lowest code first", () => {
    const styles = styleIndex([white, black, ivory]);
    expect(styles.otherColours(black)).toEqual(["Ivory", "White"]);
    expect(styles.otherColours(black, new Set([ivory.id]))).toEqual(["White"]);
    const gone = { ...white, variants: soldOut };
    const twin = item("HZ602-BLK", { color: "black" });
    const withGone = styleIndex([black, ivory, gone, twin]);
    expect(withGone.otherColours(black)).toEqual(["Ivory"]);
    expect(withGone.otherColours(item("XX-1", { color: "Red" }))).toEqual([]);
  });

  it("keeps the first item of each design", () => {
    const linen = item("LP-100", { name: "Linen Pants", color: "Beige" });
    const styles = styleIndex([black, ivory, white, linen]);
    expect(onePerStyle([ivory, black, linen, white], (product) => styles.styleOf(product)).map((product) => product.sku)).toEqual(["HZ602-IVO", "LP-100"]);
  });
});
