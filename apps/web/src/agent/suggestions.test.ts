import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { styleIndex } from "../catalog/styles";
import { firstLook, isSuggestionMessage, suggestionFor, suggestionMessage, type SuggestionInput } from "./suggestions";

const item = (sku: string, over: Partial<CatalogItem> = {}): CatalogItem => ({
  id: `id-${sku}`,
  sku,
  name: "Booti Lawn Kurta",
  description: "",
  category: "kurta",
  color: null,
  material: "lawn",
  styleTags: [],
  aliases: [],
  pricePkr: 3_450,
  createdAt: "2026-11-01T00:00:00Z",
  variants: [{ size: "M", normalizedSize: "M", stockQty: 4 }],
  imagePaths: [],
  aiText: "",
  ...over,
});

const maroon = item("HZ101-MAR", { color: "Maroon" });
const teal = item("HZ101-TEA", { color: "Teal" });
const ajrak = item("HZ102-NAV", { name: "Ajrak Cotton Kurta", color: "Navy", material: "cotton", pricePkr: 4_250 });
const silk = item("HZ103-BLK", { name: "Silk Kurta", color: "Black", material: "silk", pricePkr: 9_900 });
const suit = item("HZ201-PIN", { name: "Three-Piece Lawn Suit", category: "lawn suit", color: "Pink", pricePkr: 8_950 });
const catalog = [maroon, teal, ajrak, silk, suit];
const site = "https://huzaifa.pk";

const input = (over: Partial<SuggestionInput> = {}): SuggestionInput => ({
  language: "roman_ur",
  cards: [maroon],
  catalog,
  exclude: new Set(),
  styles: styleIndex(catalog),
  ...over,
});

describe("suggestionMessage", () => {
  it("lists each piece with its price and page, then the category on the website, in the customer's language", () => {
    const items = [ajrak];
    expect(suggestionMessage({ language: "en", items, more: { category: "kurta" }, siteUrl: site })).toBe(
      "You may also like:\n• Ajrak Cotton Kurta (Navy) – Rs 4,250 – https://huzaifa.pk/product/hz102-nav\nBrowse the Kurta collection: https://huzaifa.pk/?category=kurta",
    );
    expect(suggestionMessage({ language: "roman_ur", items, more: { category: "lawn suit" }, siteUrl: site })).toBe(
      "Ye bhi pasand aa sakte hain:\n• Ajrak Cotton Kurta (Navy) – Rs 4,250 – https://huzaifa.pk/product/hz102-nav\nLawn Suit collection dekhein: https://huzaifa.pk/?category=lawn+suit",
    );
    expect(suggestionMessage({ language: "ur", items, more: { category: "kurta" }, siteUrl: site })).toBe(
      "یہ بھی پسند آ سکتے ہیں:\n• Ajrak Cotton Kurta (Navy) – Rs 4,250 – https://huzaifa.pk/product/hz102-nav\nKurta کلیکشن دیکھیں: https://huzaifa.pk/?category=kurta",
    );
  });

  it("links nothing without the website's address", () => {
    expect(suggestionMessage({ language: "en", items: [ajrak, silk], more: { category: "kurta" } })).toBe(
      "You may also like:\n• Ajrak Cotton Kurta (Navy) – Rs 4,250\n• Silk Kurta (Black) – Rs 9,900",
    );
    expect(suggestionMessage({ language: "en", items: [], more: { category: "kurta" } })).toBeNull();
    expect(suggestionMessage({ language: "en", items: [], more: { category: "kurta" }, siteUrl: site })).toBe("Browse the Kurta collection: https://huzaifa.pk/?category=kurta");
  });

  it("links the kids' pieces on their own, of one kind or of every kind", () => {
    const line = (language: "en" | "roman_ur" | "ur", category?: string) => suggestionMessage({ language, items: [], more: { kids: true, category }, siteUrl: site });
    expect(line("en")).toBe("Browse the kids' collection: https://huzaifa.pk/?age=kids");
    expect(line("en", "jeans")).toBe("Browse the kids' Jeans collection: https://huzaifa.pk/?category=jeans&age=kids");
    expect(line("roman_ur")).toBe("Kids collection dekhein: https://huzaifa.pk/?age=kids");
    expect(line("ur", "jeans")).toBe("بچوں کی Jeans کلیکشن دیکھیں: https://huzaifa.pk/?category=jeans&age=kids");
    for (const language of ["en", "roman_ur", "ur"] as const) expect(isSuggestionMessage(line(language)!), language).toBe(true);
  });
});

describe("suggestionFor", () => {
  it("follows one new card with related pieces of other designs and the card's category", () => {
    expect(suggestionFor(input({ siteUrl: site }))).toEqual({
      text: [
        "Ye bhi pasand aa sakte hain:",
        "• Ajrak Cotton Kurta (Navy) – Rs 4,250 – https://huzaifa.pk/product/hz102-nav",
        "• Silk Kurta (Black) – Rs 9,900 – https://huzaifa.pk/product/hz103-blk",
        "• Three-Piece Lawn Suit (Pink) – Rs 8,950 – https://huzaifa.pk/product/hz201-pin",
        "Kurta collection dekhein: https://huzaifa.pk/?category=kurta",
      ].join("\n"),
      productIds: [ajrak.id, silk.id, suit.id],
    });
  });

  it("never suggests the card's other colours (the card names them), what was shown lately or the cards themselves", () => {
    const found = suggestionFor(input({ exclude: new Set([silk.id]) }));
    expect(found?.productIds).toEqual([ajrak.id, suit.id]);
    expect(found?.text).not.toContain("Teal");
    expect(suggestionFor(input({ cards: [maroon, ajrak] }))?.productIds).toEqual([silk.id, suit.id]);
  });

  it("after three cards gives only the way to the rest of the category, and nothing without the website", () => {
    const cards = [maroon, ajrak, silk];
    expect(suggestionFor(input({ cards, siteUrl: site }))).toEqual({ text: "Kurta collection dekhein: https://huzaifa.pk/?category=kurta", productIds: [] });
    expect(suggestionFor(input({ cards }))).toBeNull();
  });

  it("doesn't repeat a category link the reply already has, and needs a new card", () => {
    const text = suggestionFor(input({ siteUrl: site, linked: new Set(["https://huzaifa.pk/?category=kurta"]) }))?.text ?? "";
    expect(text).toContain("• Ajrak Cotton Kurta (Navy)");
    expect(text).not.toContain("collection dekhein");
    expect(suggestionFor(input({ cards: [] }))).toBeNull();
  });

  it("never points to a category with nothing in stock (after the card of a sold-out piece they asked for)", () => {
    const shalwar = item("HZ301-BLK", { name: "Cotton Shalwar", category: "shalwar", color: "Black", material: "cotton", variants: [{ size: "Free Size", normalizedSize: "FREE", stockQty: 0 }] });
    const withShalwar = [...catalog, shalwar];
    const found = suggestionFor(input({ cards: [shalwar], catalog: withShalwar, styles: styleIndex(withShalwar), siteUrl: site }));
    expect(found?.text).not.toContain("collection dekhein");
    // Pieces in stock like it are still suggested.
    expect(found?.productIds).toEqual([ajrak.id]);
  });

  it("leads from kids' pieces only to kids' pieces, of the same kind while there are more", () => {
    const boys = item("KD1", { name: "Boys Denim Jeans", category: "jeans" });
    const girls = item("KD2", { name: "Girl Denim Jeans", category: "jeans" });
    const sweater = item("KD3", { name: "Kids Sweater", category: "sweater" });
    const mens = item("AD1", { name: "Levis 511 Jeans", category: "jeans" });
    const all = [boys, girls, sweater, mens];
    const after = (cards: CatalogItem[], among = all) => suggestionFor(input({ cards, catalog: among, styles: styleIndex(among), siteUrl: site }));
    expect(after([boys])).toEqual({ text: `Ye bhi pasand aa sakte hain:\n• Kids Sweater – Rs 3,450 – ${site}/product/kd3\nKids Jeans collection dekhein: ${site}/?category=jeans&age=kids`, productIds: [sweater.id] });
    // Both kids' jeans are shown already: every other kids' piece is the way on.
    expect(after([boys, girls])?.text).toContain(`Kids collection dekhein: ${site}/?age=kids`);
    expect(after([mens])?.text ?? "").not.toMatch(/Boys|Girl|Kids|age=kids/);
  });

  it("has nothing to say when nothing related is in stock and the website is unknown", () => {
    const soldOutKurta = item("HZ104-RED", { name: "Cotton Kurta", color: "Red", material: "cotton", variants: [{ size: "M", normalizedSize: "M", stockQty: 0 }] });
    const alone = [maroon, soldOutKurta, item("HZ403-MAR", { name: "Jamawar Waistcoat", category: "waistcoat", material: "jamawar" })];
    expect(suggestionFor(input({ catalog: alone, styles: styleIndex(alone) }))).toBeNull();
    // In stock, the same kurta is suggested: it was left out for being sold out, not for being unrelated.
    const restocked = [maroon, { ...soldOutKurta, variants: [{ size: "M", normalizedSize: "M", stockQty: 2 }] }];
    expect(suggestionFor(input({ catalog: restocked, styles: styleIndex(restocked) }))?.text).toContain("• Cotton Kurta (Red)");
  });
});

describe("the very piece they asked for", () => {
  const trouser = item("HZ601-BLK", { name: "Cambric Straight Trouser", category: "trouser", color: "Black", pricePkr: 2_450 });
  const shop = [...catalog, trouser];
  const about = (over: Partial<SuggestionInput> = {}) => suggestionFor(input({ catalog: shop, styles: styleIndex(shop), siteUrl: site, picked: true, ...over }));

  it("gets what is worn with it, not more of the kind", () => {
    const found = about();
    expect(found?.text).toBe("Is ke saath ye bhi acha lagega:\n• Cambric Straight Trouser (Black) – Rs 2,450 – https://huzaifa.pk/product/hz601-blk\nKurta collection dekhein: https://huzaifa.pk/?category=kurta");
    expect(found?.productIds).toEqual([trouser.id]);
    expect(isSuggestionMessage(found!.text)).toBe(true);
    expect(about({ picked: false })?.text).toMatch(/^Ye bhi pasand aa sakte hain:\n• Ajrak Cotton Kurta/);
  });

  it("gets similar ones when nothing in the shop goes with it", () => {
    expect(about({ exclude: new Set([trouser.id]) })?.text).toMatch(/^Ye bhi pasand aa sakte hain:\n• Ajrak Cotton Kurta/);
  });
});

describe("firstLook", () => {
  it("lists a few pieces and the whole catalog, in the customer's language", () => {
    expect(firstLook({ language: "roman_ur", items: [ajrak, silk], siteUrl: site })).toBe(
      "Ye abhi stock mein hain:\n• Ajrak Cotton Kurta (Navy) – Rs 4,250 – https://huzaifa.pk/product/hz102-nav\n• Silk Kurta (Black) – Rs 9,900 – https://huzaifa.pk/product/hz103-blk\nPoora catalog yahan dekhein: https://huzaifa.pk",
    );
    for (const language of ["en", "ur"] as const) expect(firstLook({ language, items: [ajrak], siteUrl: site })).toMatch(/\n• Ajrak Cotton Kurta \(Navy\) – Rs 4,250 – [^]*https:\/\/huzaifa\.pk$/);
    expect(firstLook({ language: "en", items: [ajrak] })).not.toContain("http");
    expect(firstLook({ language: "en", items: [], siteUrl: site })).toBeNull();
  });
});

describe("isSuggestionMessage", () => {
  it("knows the messages code adds after the cards", () => {
    expect(isSuggestionMessage("You may also like:\n• Silk Kurta (Black) – Rs 9,900")).toBe(true);
    expect(isSuggestionMessage("یہ بھی پسند آ سکتے ہیں:\n• Silk Kurta (Black) – Rs 9,900")).toBe(true);
    expect(isSuggestionMessage("Kurta collection dekhein: https://huzaifa.pk/?category=kurta")).toBe(true);
    expect(isSuggestionMessage("Ye dekhein 👇")).toBe(false);
    expect(isSuggestionMessage("Poora catalog yahan dekhein: https://huzaifa.pk/")).toBe(false);
  });
});
