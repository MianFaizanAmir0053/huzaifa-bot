import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogItem } from "../../../catalog/search";
import { DEFAULT_SHOP_SETTINGS, type ShopSettings } from "../../../shop/settings";

const requireAdmin = vi.hoisted(() => vi.fn());
const loadShopSettings = vi.hoisted(() => vi.fn());
const saveShopSettings = vi.hoisted(() => vi.fn());
const item = (sku: string, name: string, category: string): CatalogItem => ({
  id: `id-${sku}`, sku, name, category, description: "", color: null, material: null, styleTags: [], aliases: [], pricePkr: 2500,
  createdAt: "2026-12-01T00:00:00Z", variants: [{ size: "M", normalizedSize: "M", stockQty: 3 }], imagePaths: [], aiText: "",
});

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("../../../auth/admin", () => ({ requireAdmin }));
vi.mock("../../../lib/supabase/service", () => ({ createSupabaseServiceClient: () => ({}) }));
vi.mock("../../../shop/settings-store", () => ({ loadShopSettings, saveShopSettings }));
vi.mock("../../../storefront/catalog", () => ({ loadPlainItems: async () => [item("S1", "Norda Sweatshirt", "sweatshirt"), item("S2", "Zara Sweatshirt", "sweatshirt"), item("H1", "Plain Hoodie", "hoodie")] }));

const { bringBack, putAway, saveAnswer } = await import("./actions");

// What the shop has saved, changed by another window too.
let shop: ShopSettings;
beforeEach(() => {
  shop = { ...DEFAULT_SHOP_SETTINGS, shopName: "Norda", returns: "", otherFaq: "We stitch." };
  requireAdmin.mockReset().mockResolvedValue(undefined);
  loadShopSettings.mockReset().mockImplementation(async () => shop);
  saveShopSettings.mockReset().mockImplementation(async (_client: unknown, next: ShopSettings) => void (shop = next));
});
const NECK = { key: "neck:sweatshirt", place: "facts", words: "What neck do they have?" };
const GIFTS = { key: "other:gift packing", place: "otherFaq", words: "Asks whether gift packing is available" };

describe("saving an answer", () => {
  it("writes a fact for the ticked pieces and nothing else", async () => {
    expect(await saveAnswer(NECK, { to: "pieces", skus: ["S1", "S2"] }, " Round neck ")).toEqual({ message: "Saved. The bot uses it within a minute." });
    expect(shop.productFacts).toEqual([{ id: expect.any(String), covers: "", fact: "Round neck", also: ["S1", "S2"], except: [] }]);
    expect({ ...shop, productFacts: [] }).toEqual({ ...DEFAULT_SHOP_SETTINGS, shopName: "Norda", otherFaq: "We stitch." });
    expect(loadShopSettings).toHaveBeenCalledWith(expect.anything(), { fresh: true });
  });

  it("writes one for the whole kind", async () => {
    await saveAnswer(NECK, { to: "kind", covers: "sweatshirts" }, "Round neck");
    expect(shop.productFacts).toMatchObject([{ covers: "sweatshirts", also: [] }]);
  });

  it("says when the words don't answer the question", async () => {
    expect((await saveAnswer(NECK, { to: "pieces", skus: ["S1"] }, "Very nice")).message).toMatch(/question stays/);
    expect(shop.productFacts).toHaveLength(1);
  });

  it("adds to Shop info and puts a question in words away", async () => {
    expect((await saveAnswer(GIFTS, { to: "shop" }, "Gift packing is free.")).message).toMatch(/^Saved in Shop info/);
    expect(shop.otherFaq).toBe("We stitch.\nGift packing is free.");
    expect(shop.questionsPutAway).toEqual([{ key: GIFTS.key, at: expect.any(String) }]);
  });

  it("refuses what it can't read, and saves nothing", async () => {
    const refused = [
      await saveAnswer(NECK, { to: "shop" }, "Round neck"),
      await saveAnswer(NECK, { to: "pieces", skus: [] }, "Round neck"),
      await saveAnswer(NECK, { to: "pieces", skus: ["GONE"] }, "Round neck"),
      await saveAnswer(NECK, { to: "pieces", skus: ["S1"] }, " "),
      await saveAnswer(GIFTS, { to: "shop" }, "x".repeat(1_001)),
      await saveAnswer({ ...NECK, key: "moon:sweatshirt" }, { to: "pieces", skus: ["S1"] }, "Round neck"),
      await saveAnswer({ ...NECK, place: "adminNumber" }, { to: "shop" }, "Round neck"),
      await putAway(""),
    ];
    expect(refused.every(({ error }) => error)).toBe(true);
    expect(saveShopSettings).not.toHaveBeenCalled();
  });

  it("is for the owner alone", async () => {
    requireAdmin.mockRejectedValue(new Error("signed out"));
    await expect(saveAnswer(NECK, { to: "pieces", skus: ["S1"] }, "Round neck")).rejects.toThrow("signed out");
    await expect(putAway(NECK.key)).rejects.toThrow("signed out");
    await expect(bringBack(NECK.key)).rejects.toThrow("signed out");
    expect(saveShopSettings).not.toHaveBeenCalled();
  });

  it("says so when the shop's settings can't be read", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    loadShopSettings.mockRejectedValue(new Error("storage"));
    expect(await saveAnswer(NECK, { to: "pieces", skus: ["S1"] }, "Round neck")).toEqual({ error: "Could not save. Try again." });
  });
});

describe("a question that isn't needed", () => {
  it("is put away once, and can be brought back", async () => {
    await putAway(NECK.key);
    await putAway(NECK.key);
    expect(shop.questionsPutAway.map(({ key }) => key)).toEqual([NECK.key]);
    await bringBack(NECK.key);
    expect(shop.questionsPutAway).toEqual([]);
  });
});
