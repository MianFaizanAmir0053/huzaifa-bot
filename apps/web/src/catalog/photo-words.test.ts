import { describe, expect, it } from "vitest";
import { captionFit, hasPhotoWords, narrowPhotoHits, photoWords } from "./photo-words";
import type { CatalogItem } from "./search";
import { confidentPhotoHit, photoCandidates, type PhotoHit } from "./semantic";

const item = (id: string, over: Partial<CatalogItem>): CatalogItem => ({
  id,
  sku: id.toUpperCase(),
  name: "Booti Lawn Kurta",
  description: "Elegant and comfortable for every day.",
  category: "kurta",
  color: null,
  material: "lawn",
  styleTags: ["booti"],
  aliases: [],
  pricePkr: 3_450,
  createdAt: "2026-11-01T00:00:00Z",
  variants: [{ size: "M", normalizedSize: "M", stockQty: 3 }],
  imagePaths: [`${id}.jpg`],
  aiText: "",
  ...over,
});

const maroonKurta = item("mk", { sku: "HZ101-MAR", color: "Maroon" });
const tealKurta = item("tk", { sku: "HZ101-TEA", color: "Teal" });
const abaya = item("ab", { sku: "AB-200", name: "Maroon Nida Abaya", category: "abaya", color: "Maroon", material: "nida", styleTags: [] });
const suit = item("su", { sku: "LS-300", name: "Three-Piece Lawn Suit", category: "lawn suit", color: "Pink", styleTags: ["3 piece"] });
const products = new Map([maroonKurta, tealKurta, abaya, suit].map((product) => [product.id, product]));

const hit = (id: string, similarity: number): PhotoHit => ({ id, similarity, imagePath: `${id}.jpg` });
// The abaya's photo looks most like the customer's, the maroon kurta less so.
const hits = [hit("ab", 0.82), hit("tk", 0.8), hit("mk", 0.7), hit("su", 0.66)];
const ids = (list: { id: string }[]) => list.map((entry) => entry.id);

describe("product words in a photo's caption", () => {
  it("reads the garment and colour, in English, Roman Urdu or Urdu", () => {
    expect(photoWords("ye maroon kurta M mein hai?")).toEqual({ category: "kurta", color: "maroon", words: [] });
    expect(photoWords("laal kameez")).toEqual({ category: "shirt", color: "red", words: [] });
    expect(photoWords("یہ لال کرتا ہے؟")).toEqual({ category: "kurta", color: "red", words: [] });
  });

  it("keeps other describing words (fabric, print, a code) and drops filler, sizes and prices", () => {
    expect(photoWords("booti print lawn wala, L size").words).toEqual(["booti", "print", "lawn"]);
    expect(photoWords("HZ101 wala").words).toEqual(["hz101"]);
    expect(photoWords("same design chahiye, kitne ka hai? Rs 3000 tak")).toEqual({ words: [] });
  });

  it("says whether the caption names anything about the product", () => {
    expect(hasPhotoWords(photoWords("kurta"))).toBe(true);
    expect(hasPhotoWords(photoWords("lawn"))).toBe(true);
    expect(hasPhotoWords(photoWords("ye wala available hai?"))).toBe(false);
    expect(hasPhotoWords(photoWords(""))).toBe(false);
  });

  it("weighs the garment over the colour over other words, and flags the wrong garment", () => {
    const words = photoWords("maroon kurta");
    expect(captionFit(maroonKurta, words)).toEqual({ agreement: 5, contradicts: false });
    expect(captionFit(tealKurta, words)).toEqual({ agreement: 3, contradicts: false });
    // A suit is a related garment, pink a related colour.
    expect(captionFit(suit, words)).toEqual({ agreement: 2.5, contradicts: false });
    expect(captionFit(abaya, words)).toEqual({ agreement: 2, contradicts: true });
    // The description's general words don't count.
    expect(captionFit(tealKurta, photoWords("elegant")).agreement).toBe(0);
  });
});

describe("narrowing photo hits by the caption", () => {
  it("orders by similarity, the words only reordering hits about as close as the most similar one", () => {
    // The abaya and the teal kurta are about equally close: the kurta fits "kurta" better. The maroon kurta fits best
    // but looks much less like the photo, so it doesn't jump ahead; the abaya, the most similar, is never dropped.
    const narrowed = narrowPhotoHits(hits, photoWords("ye maroon kurta hai?"), products);
    expect(ids(narrowed)).toEqual(["tk", "ab", "mk", "su"]);
    expect(narrowed[0]).toEqual({ id: "tk", similarity: 0.8, imagePath: "tk.jpg", agreement: 3 });
    expect(ids(narrowPhotoHits([hit("tk", 0.8), hit("mk", 0.78)], photoWords("maroon kurta"), products))).toEqual(["mk", "tk"]);
  });

  it("drops the wrong garment when it isn't the most similar", () => {
    expect(ids(narrowPhotoHits(hits, photoWords("abaya"), products))).toEqual(["ab"]);
    expect(ids(narrowPhotoHits([hit("tk", 0.82), hit("ab", 0.8), hit("mk", 0.7)], photoWords("maroon kurta"), products))).toEqual(["tk", "mk"]);
  });

  it("ranks by shared words when the caption names no garment, dropping nothing", () => {
    expect(ids(narrowPhotoHits(hits, photoWords("lawn ka hai?"), products))).toEqual(["tk", "ab", "mk", "su"]);
  });

  it("drops nothing when no hit fits: the words may be wrong, the photo still counts", () => {
    expect(ids(narrowPhotoHits(hits, photoWords("shoes"), products))).toEqual(["ab", "tk", "mk", "su"]);
  });

  it("leaves out hits for products that aren't in the catalog", () => {
    expect(ids(narrowPhotoHits([hit("gone", 0.95), ...hits], photoWords("kurta"), products))).toEqual(["tk", "ab", "mk", "su"]);
  });

  it("changes the order of what the model compares, counting closeness from the most similar hit", () => {
    expect(ids(photoCandidates(hits))).toEqual(["ab", "tk"]);
    const narrowed = narrowPhotoHits(hits, photoWords("maroon kurta"), products);
    expect(ids(photoCandidates(narrowed, { ordered: true }))).toEqual(["tk", "ab"]);
    // Still never below the minimum similarity, and close to the most similar one.
    expect(ids(photoCandidates([hit("a", 0.9), hit("b", 0.59), hit("c", 0.8)], { ordered: true }))).toEqual(["a"]);
    expect(ids(photoCandidates([hit("a", 0.8), hit("b", 0.95)], { ordered: true }))).toEqual(["b"]);
  });

  it("lets the rules trust the best-fitting hit only when it is also clearly the most similar", () => {
    expect(confidentPhotoHit([hit("a", 0.95), hit("b", 0.88)], { ordered: true })?.id).toBe("a");
    // The words never make a weak match confident, nor pass over a much more similar photo.
    expect(confidentPhotoHit([hit("a", 0.8), hit("b", 0.95)], { ordered: true })).toBeNull();
    expect(confidentPhotoHit([hit("a", 0.93), hit("b", 0.95)], { ordered: true })).toBeNull();
    expect(confidentPhotoHit([hit("a", 0.8), hit("b", 0.95)])?.id).toBe("b");
  });
});

// The review's case: the customer's screenshot of the shop's own post of the maroon booti kurta matches it near-identically
// (0.95), while other garments' photos land around 0.65–0.75 (semantic.ts). Whatever the caption says, that match keeps
// its place: the words only order photos that are about as close as the best one.
describe("a near-identical photo with a caption", () => {
  const real = item("real", { sku: "HZ101-MAR", color: "Maroon" });
  const others = [
    ...[0, 1, 2].map((n) => item(`r${n}`, { sku: `RK-${n}`, name: `Red Kurta ${n}`, color: "Red", styleTags: [] })),
    ...[0, 1, 2].map((n) => item(`s${n}`, { sku: `CS-${n}`, name: `Cotton Shirt ${n}`, category: "shirt", color: "Blue", material: "cotton", styleTags: [] })),
    ...[0, 1].map((n) => item(`d${n}`, { sku: `CD-${n}`, name: `Chiffon Dupatta ${n}`, category: "dupatta", color: "Maroon", material: "chiffon", styleTags: [] })),
    item("t0", { sku: "CT-0", name: "Cambric Trouser", category: "trouser", color: "White", material: "cambric", styleTags: [] }),
  ];
  const shop = new Map([real, ...others].map((product) => [product.id, product]));
  const close = [
    hit("real", 0.95),
    hit("r0", 0.75),
    hit("r1", 0.73),
    hit("r2", 0.72),
    hit("s0", 0.71),
    hit("s1", 0.7),
    hit("s2", 0.7),
    hit("d0", 0.69),
    hit("d1", 0.68),
    hit("t0", 0.67),
  ];

  it.each(["ye red kurta available hai?", "is kurta ke saath trouser milega?", "kya is ke saath dupatta bhi hai?", "ye kameez kitne ki hai?", "ye maroon kurta hai?"])(
    "keeps it first, the one the model compares and the rules' pick: %s",
    (caption) => {
      const ranked = narrowPhotoHits(close, photoWords(caption), shop);
      expect(ranked[0]?.id).toBe("real");
      expect(ids(photoCandidates(ranked, { ordered: true }))).toEqual(["real"]);
      expect(confidentPhotoHit(ranked, { ordered: true })?.id).toBe("real");
    },
  );

  it("never drops the most similar photo, even when the caption names another garment", () => {
    const ranked = narrowPhotoHits(close, photoWords("dupatta hai?"), shop);
    expect(ids(ranked).slice(0, 3)).toEqual(["real", "d0", "d1"]);
  });

  it("reads a garment that goes with the photo's piece as not being it", () => {
    expect(photoWords("is kurta ke saath trouser milega?")).toEqual({ category: "kurta", words: [] });
    expect(photoWords("kya is ke saath dupatta bhi hai?")).toEqual({ words: [] });
    expect(photoWords("iske sath matching dupatta?")).toEqual({ words: [] });
    expect(photoWords("ye kurta with matching trouser hai?")).toEqual({ category: "kurta", words: [] });
    expect(photoWords("is kurta ke liye dupatta chahiye")).toEqual({ category: "kurta", words: [] });
    expect(photoWords("ye maroon kurta hai? iske saath dupatta?")).toEqual({ category: "kurta", color: "maroon", words: [] });
  });

  it("never lets the model's few photos leave out the most similar one", () => {
    // Four about as close: the three fitting the words come first, but the closest photo stays among those compared.
    const list = [hit("b", 0.8), hit("c", 0.79), hit("d", 0.78), hit("a", 0.81)];
    expect(ids(photoCandidates(list, { ordered: true }))).toEqual(["b", "c", "a"]);
  });
});
