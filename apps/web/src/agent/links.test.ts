import { describe, expect, it } from "vitest";
import { catalogUrl, categoryUrl, liveCategory, productUrl, publicSiteUrl } from "./links";

const site = "https://huzaifa.pk";

describe("catalog links", () => {
  it("builds the product, catalog and category pages the website serves", () => {
    expect(productUrl(site, "HZ602-BLA")).toBe("https://huzaifa.pk/product/hz602-bla");
    expect(catalogUrl(site)).toBe("https://huzaifa.pk/");
    expect(categoryUrl(site, "Lawn Suit")).toBe("https://huzaifa.pk/?category=lawn+suit");
  });
});

describe("liveCategory", () => {
  const categories = ["kurta", "lawn suit", "shirt", "trouser"];

  it("finds the category however the customer or the model writes it", () => {
    expect(liveCategory("Kurta", categories)).toBe("kurta");
    expect(liveCategory("kurtas", categories)).toBe("kurta");
    expect(liveCategory("Lawn Suits", categories)).toBe("lawn suit");
    // The shop vocabulary: a kameez is a shirt, and the only suits are lawn suits.
    expect(liveCategory("kameez", categories)).toBe("shirt");
    expect(liveCategory("suits", categories)).toBe("lawn suit");
  });

  it("gives up on a category the shop doesn't have, or when several fit", () => {
    expect(liveCategory("jeans", categories)).toBeUndefined();
    expect(liveCategory("", categories)).toBeUndefined();
    expect(liveCategory("suit", ["lawn suit", "linen suit"])).toBeUndefined();
  });
});

describe("publicSiteUrl", () => {
  it("keeps a public address, without a trailing slash", () => {
    expect(publicSiteUrl("https://huzaifa.pk/")).toBe("https://huzaifa.pk");
    expect(publicSiteUrl(" https://shop.huzaifa.pk ")).toBe("https://shop.huzaifa.pk");
    expect(publicSiteUrl("https://huzaifa-bot.vercel.app")).toBe("https://huzaifa-bot.vercel.app");
    expect(publicSiteUrl("https://example.com/shop/")).toBe("https://example.com/shop");
  });

  it("drops a query, a fragment or a login, which would break every link built on it", () => {
    expect(publicSiteUrl("https://user:secret@huzaifa.pk/?ref=x#top")).toBe("https://huzaifa.pk");
  });

  it("never lets customers get a local, private or malformed address", () => {
    for (const url of [
      undefined,
      "",
      "http://localhost:3000",
      "http://app.localhost:3000",
      "http://127.0.0.1:3000",
      "http://0.0.0.0:3000",
      "http://[::1]:3000",
      "http://192.168.1.20:3000",
      "http://10.0.0.5",
      "http://172.20.1.1",
      "http://shop-pc.local",
      "http://shop-pc:3000",
      "ftp://huzaifa.pk",
      "huzaifa.pk",
      "not a url",
    ]) {
      expect(publicSiteUrl(url), String(url)).toBeUndefined();
    }
  });
});
