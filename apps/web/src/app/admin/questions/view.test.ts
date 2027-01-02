import { describe, expect, it } from "vitest";
import type { ProductFact } from "../../../catalog/facts";
import type { CatalogItem } from "../../../catalog/search";
import { DEFAULT_SHOP_SETTINGS } from "../../../shop/settings";
import type { Ask } from "../../../unanswered/list";
import { answers, topicOfKey, viewOf, withAnswer, withText } from "./view";

const item = (sku: string, name: string, category: string): CatalogItem => ({
  id: `id-${sku}`, sku, name, category, description: "", color: null, material: null, styleTags: [], aliases: [], pricePkr: 2500,
  createdAt: "2026-12-01T00:00:00Z", variants: [{ size: "M", normalizedSize: "M", stockQty: 3 }], imagePaths: [], aiText: "",
});
const items = [item("S1", "Norda Sweatshirt", "sweatshirt"), item("S2", "Zara Sweatshirt", "sweatshirt"), item("H1", "Plain Hoodie", "hoodie")];
const shop = DEFAULT_SHOP_SETTINGS;
const NOW = Date.parse("2026-12-02T12:00:00Z");
const line = (more: Partial<ProductFact>): ProductFact => ({ id: "new", covers: "", fact: "Round neck", also: ["S1"], except: [], ...more });

describe("a question on the page", () => {
  const asks: Ask[] = [
    { at: "2026-12-02T10:00:00Z", conversationId: "c1", words: "collar hai?", answer: "Ji round neck hain", items: [{ topic: "neck", want: "collar", skus: ["S1"] }] },
    { at: "2026-12-01T10:00:00Z", conversationId: "c2", words: null, answer: null, items: [{ topic: "other", want: "Customer asks about gift cards", skus: [] }] },
  ];

  it("says what it is about, who asked and what the team answered", () => {
    const [neck, other] = viewOf(asks, items, shop, NOW);
    expect(neck).toMatchObject({
      key: "neck:sweatshirt", title: "What neck do they have?", about: "Sweatshirts", wants: ["collar"], customers: 1, last: "2 h ago", place: "facts",
      pieces: [{ sku: "S1", name: "Norda Sweatshirt", href: "/admin/products/id-S1" }], kind: { covers: "sweatshirts", count: 2 }, suggestion: "Round neck", example: "Round neck",
    });
    expect(neck!.asks).toEqual([{ when: "2 h ago", date: "2 Dec, 3:00 pm", href: "/admin/conversations/c1", words: "collar hai?", answer: "Ji round neck hain" }]);
    expect(other).toMatchObject({ title: "Asks about gift cards", about: null, place: "otherFaq", suggestion: null, kind: null });
    expect(topicOfKey(other!.key)).toBe("other");
    expect(topicOfKey("moon:x")).toBeUndefined();
  });
});

describe("an answer", () => {
  it("is a line of its own, or joins the one that says the same of pieces picked by hand", () => {
    expect(withAnswer([], line({}))).toEqual([line({})]);
    expect(withAnswer([line({ id: "a", fact: "round neck", also: ["S2"], except: ["S1"] })], line({}))).toEqual([line({ id: "a", fact: "round neck", also: ["S2", "S1"], except: [] })]);
    expect(withAnswer([line({ id: "a", covers: "hoodies", also: [] })], line({}))).toHaveLength(2);
    expect(withAnswer(Array.from({ length: 200 }, (_, at) => line({ id: `${at}`, fact: `Fact ${at}` })), line({}))).toMatch(/^Not saved/);
  });

  it("settles the question when the bot can read it", () => {
    const saved = (fact: string) => answers("neck", items, { ...shop, productFacts: [line({ fact })] }, [items[0]!]);
    expect(saved("Round neck")).toBe(true);
    expect(saved("Very nice")).toBe(false);
  });

  it("goes below what Shop info says already, and names its topic when it doesn't itself", () => {
    expect(withText(shop, "returns", "returns", "Within 7 days.")).toMatchObject({ returns: "Within 7 days." });
    expect(withText({ ...shop, otherFaq: "We stitch." }, "otherFaq", "discount", "Nahi, sab fixed hai.")).toMatchObject({ otherFaq: "We stitch.\nDiscount: Nahi, sab fixed hai." });
    expect(withText(shop, "otherFaq", "discount", "No discount, sorry.")).toMatchObject({ otherFaq: "No discount, sorry." });
    expect(withText({ ...shop, returns: "a".repeat(790) }, "returns", "returns", "Within 7 days.")).toMatch(/^Not saved/);
  });
});
