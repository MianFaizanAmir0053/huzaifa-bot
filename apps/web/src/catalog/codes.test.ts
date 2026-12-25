import { describe, expect, it } from "vitest";
import { codeKey, productsByCode } from "./codes";

const product = (sku: string) => ({ id: `id-${sku}`, sku });
const catalog = [product("HZ101-MAR"), product("HZ101-TEA"), product("K-12"), product("LV-511"), product("ABAYA"), product("5512")];
const skus = (text: string, list = catalog, limit?: number) => productsByCode(text, list, limit).map((found) => found.sku);

describe("product codes in a message", () => {
  it("compares codes without case, spaces, hyphens, underscores or dots", () => {
    expect(codeKey("hz101-mar")).toBe("HZ101MAR");
    expect(codeKey("HZ101 MAR")).toBe("HZ101MAR");
    expect(codeKey("hz101_mar")).toBe("HZ101MAR");
    expect(codeKey("K.12")).toBe("K12");
    expect(codeKey("K ۱۲")).toBe("K12");
  });

  it("reads the website's Chat on WhatsApp message", () => {
    const text = "Assalam o Alaikum, I have a question about Booti Lawn Kurta (Maroon), code HZ101-MAR. https://shop.example.com/product/hz101-mar";
    expect(skus(text)).toEqual(["HZ101-MAR"]);
  });

  it("finds a code after code, kod, sku, کوڈ or #", () => {
    for (const text of ["code HZ101-MAR", "Code: hz101 mar", "CODE NO. hz101_mar", "kod HZ101MAR", "sku hz101-mar hai?", "کوڈ HZ101-MAR", "#HZ101-MAR", "# hz101 mar"]) {
      expect(skus(text), text).toEqual(["HZ101-MAR"]);
    }
    expect(skus("code: K 12")).toEqual(["K-12"]);
    // With "code" the code needs no digit.
    expect(skus("code abaya")).toEqual(["ABAYA"]);
  });

  it("finds a product page link", () => {
    expect(skus("ye dekha tha /product/lv-511 pe")).toEqual(["LV-511"]);
    expect(skus("https://shop.example.com/product/k-12?ref=wa")).toEqual(["K-12"]);
  });

  it("finds a code written on its own, as long as it has a digit", () => {
    for (const text of ["hz101-mar available hai?", "HZ101 MAR", "ye HZ101_MAR wala", "hz101mar"]) expect(skus(text), text).toEqual(["HZ101-MAR"]);
    expect(skus("K 12 M size mein?")).toEqual(["K-12"]);
    expect(skus("koi abaya hai?")).toEqual([]);
  });

  // Shops whose till gives plain item numbers (2001, 4500) have all-digit codes. In a sentence a number is far more
  // often a budget, a price or an order number, so one counts only after code, sku or #, in a product page link, or
  // when it is the whole message.
  describe("all-digit codes", () => {
    const tillCodes = ["3000", "2500", "1024", "4500", "500", "3500", "HZ101-MAR"].map(product);
    const till = (text: string) => skus(text, tillCodes);

    it.each([
      "3000 ka hai?",
      "ye 2500 wala suit",
      "mera budget 3000 hai",
      "under 4500 kuch hai?",
      "4500 mein mil jayega?",
      "3,500 ka hai",
      "order ka number 1024 hai",
      "mera parcel abhi tak nahi aya, 1024",
      "Rs 3000 tak",
      "3000 tak",
      "5512 available hai?",
    ])("reads no code in a sentence: %s", (text) => {
      expect(till(text)).toEqual([]);
      expect(skus(text)).toEqual([]);
    });

    it("reads one after code, sku or #, in a product page link, or as the whole message", () => {
      for (const text of ["code 3000", "sku 3000 hai?", "#3000", "ye wala /product/3000", "https://huzaifa.pk/product/3000", "3000", " 3000? ", "۳۰۰۰"]) {
        expect(till(text), text).toEqual(["3000"]);
      }
      // The website's chat button for a product with an item number.
      expect(till("Assalam o Alaikum, I have a question about Silk Kurta (Gold), code 4500. https://huzaifa.pk/product/4500")).toEqual(["4500"]);
      expect(skus("5512")).toEqual(["5512"]);
    });

    it("never reads digits joined to more digits by a comma or a dot", () => {
      for (const text of ["3,500", "3.500", "35.00", "code 3.500", "#3,000", "Rs. 3,500/-", "4.500 hai?"]) expect(till(text), text).toEqual([]);
    });

    it("leaves codes with letters as they were", () => {
      expect(till("hz101-mar available hai?")).toEqual(["HZ101-MAR"]);
      expect(till("HZ101-MAR aur code 3000")).toEqual(["HZ101-MAR", "3000"]);
    });
  });

  it("doesn't take amounts, order numbers or digits written apart for codes", () => {
    expect(skus("Rs 5512 tak koi kurta?")).toEqual([]);
    expect(skus("5512 rupay ka hai?")).toEqual([]);
    expect(skus("mera order #5512 kab aayega?")).toEqual([]);
    expect(skus("order no 5512")).toEqual([]);
    expect(skus("size 55 12 chahiye")).toEqual([]);
    expect(skus("code 5512")).toEqual(["5512"]);
  });

  it("doesn't read a code across a full stop or into a longer word", () => {
    const list = [product("K12"), product("K12M")];
    expect(skus("K12. M size hai?", list)).toEqual(["K12"]);
    expect(skus("K12abc", list)).toEqual([]);
  });

  it("prefers the longest code and the exact spelling", () => {
    const list = [product("HZ101"), product("HZ101-MAR")];
    expect(skus("HZ101 MAR", list)).toEqual(["HZ101-MAR"]);
    expect(skus("HZ101 hai?", list)).toEqual(["HZ101"]);
    const twins = [product("K12"), product("K-12")];
    expect(skus("k-12", twins)).toEqual(["K-12"]);
    expect(skus("k 12", twins)).toEqual(["K12", "K-12"]);
  });

  it("returns codes in the order they appear, each once, at most three", () => {
    expect(skus("LV-511 aur code HZ101-MAR, phir se lv511")).toEqual(["LV-511", "HZ101-MAR"]);
    expect(skus("HZ101-TEA, HZ101-MAR, K12, LV-511")).toEqual(["HZ101-TEA", "HZ101-MAR", "K-12"]);
    expect(skus("HZ101-TEA, HZ101-MAR, K12, LV-511", catalog, 2)).toEqual(["HZ101-TEA", "HZ101-MAR"]);
  });

  it("ignores codes that aren't in the catalog", () => {
    expect(skus("code HZ999-RED")).toEqual([]);
    expect(skus("")).toEqual([]);
    expect(skus("code HZ101-MAR", [])).toEqual([]);
  });
});
