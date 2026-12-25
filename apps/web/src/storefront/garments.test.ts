import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GARMENTS, drawingOf, garmentFor } from "./garments";

describe("the drawing for a piece without a photo", () => {
  it("fits every kind of clothing the shop sells", () => {
    const kinds = {
      trouser: "joggers", jeans: "jeans", "t-shirt": "tee", hoodie: "hoodie", jacket: "jacket", tracksuit: "tracksuit", sweatshirt: "sweatshirt",
      "polo shirt": "polo", zipper: "zipper", shorts: "shorts", pants: "pants", sweater: "sweater", "cargo trouser": "cargo", shirt: "shirt",
      "casual shirt": "shirt", boxer: "shorts", socks: "socks", "puffer jacket": "puffer", belt: "belt", suit: "tracksuit", fleece: "sweatshirt",
      "mock neck": "sweatshirt", "rugby shirt": "polo", "co-ord set": "tracksuit", cap: "cap",
    };
    expect(Object.fromEntries(Object.keys(kinds).map((category) => [category, garmentFor(category)]))).toEqual(kinds);
  });

  it("reads the name when the category says nothing, and a puffer filed under jackets", () => {
    expect(garmentFor("branded", "Nike Hoodie")).toBe("hoodie");
    expect(garmentFor("jacket", "Alo Puffer Jacket")).toBe("puffer");
    expect(garmentFor("jacket", "Blend {hoodie}")).toBe("jacket");
    expect(garmentFor("gift card", "Voucher")).toBe("hanger");
  });

  it("is filled with the recorded colour, and with none when it isn't known or is a mix", () => {
    const jeans = { category: "jeans", name: "Levi's 511" };
    expect(drawingOf({ ...jeans, color: "Navy" })).toEqual({ garment: "jeans", cloth: "#1f2b52", pale: false });
    expect(drawingOf({ ...jeans, color: "White" }).pale).toBe(true);
    expect(drawingOf({ ...jeans, color: null }).cloth).toBeNull();
    expect(drawingOf({ ...jeans, color: "Multi" }).cloth).toBeNull();
  });

  it("exists in the drawing file under every name", () => {
    const file = readFileSync(new URL("../app/(store)/_components/garments.svg", import.meta.url), "utf8");
    expect([...file.matchAll(/<g id="([^"]+)"/g)].map((match) => match[1]).sort()).toEqual([...GARMENTS].sort());
  });
});
