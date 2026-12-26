import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { choiceFor, sizePicker } from "../storefront/sizes";
import { composeReply, createProductRefs, orderLine, publishedLinks, refFor, type ComposeInput } from "./compose";

// Links to the catalog website: code writes every one of them ({{catalog}} and {{order}} tags, the way to order at the
// end of a card); the model never types an address, except one the shop published itself in Shop info.

const item = (id: string, over: Partial<CatalogItem>): CatalogItem => ({
  id,
  sku: "KRT-1",
  name: "Ruby Kurta",
  description: "",
  category: "kurta",
  color: "red",
  material: null,
  styleTags: [],
  aliases: [],
  pricePkr: 3200,
  createdAt: "2026-09-01T00:00:00Z",
  variants: [{ size: "S", normalizedSize: "S", stockQty: 2 }],
  imagePaths: [],
  aiText: "",
  ...over,
});
const kurta = item("22222222-2222-4222-8222-222222222222", {});
const suit = item("33333333-3333-4333-8333-333333333333", { sku: "LS-9", name: "Lawn Suit", category: "lawn suit", color: "pink", imagePaths: ["products/33333333-3333-4333-8333-333333333333/a.jpg"] });
const site = "https://huzaifa.pk";

function compose(messages: string[], extra: Partial<ComposeInput> = {}, showProducts: string[] = [], sanitize = false) {
  const refs = createProductRefs();
  refFor(refs, kurta);
  refFor(refs, suit);
  return composeReply(
    {
      draft: { language: "roman_ur", messages, showProducts },
      chatId: "c@lid",
      refs,
      products: new Map([kurta, suit].map((product) => [product.id, product])),
      publicUrl: (path) => `https://cdn/${path}`,
      ...extra,
    },
    { sanitize },
  );
}
const texts = (result: ReturnType<typeof compose>) => result.actions.flatMap((action) => (action.type === "text" ? [action.text] : []));

describe("catalog tags", () => {
  it("become the website's address, or one category on it, and the reply reports the links it carries", () => {
    const result = compose(["Poora catalog yahan dekhein: {{catalog}}", "Kurtas yahan hain: {{catalog:Kurtas}}. Koi pasand aye to bataen!"], { siteUrl: site });
    expect(texts(result)).toEqual(["Poora catalog yahan dekhein: https://huzaifa.pk/", "Kurtas yahan hain: https://huzaifa.pk/?category=kurta\nKoi pasand aye to bataen!"]);
    expect(result.links).toEqual(["https://huzaifa.pk/", "https://huzaifa.pk/?category=kurta"]);
    expect(result.issues).toEqual([]);
  });

  it("link the whole catalog for a category the shop doesn't have, and keep punctuation off the address", () => {
    const result = compose(["Jeans abhi nahi hain, ye dekhein: {{catalog:jeans}}."], { siteUrl: site });
    expect(texts(result)).toEqual(["Jeans abhi nahi hain, ye dekhein: https://huzaifa.pk/"]);
  });

  it("are left out cleanly when the website's address isn't known", () => {
    const result = compose(["Aap ko kya chahiye? Ya poora catalog yahan dekhein: {{catalog}}", "Kurte dekhein, ya sab yahan: {{catalog:kurta}}"]);
    expect(texts(result)).toEqual(["Aap ko kya chahiye?", "Kurte dekhein"]);
    expect(result.links).toEqual([]);
    expect(result.issues).toEqual([]);
  });
});

describe("order tags", () => {
  it("become the piece's page, with the size picked when it comes in it", () => {
    const result = compose(["Ji haan! Yahan se order kar dein: {{order:P1:S}}", "Ya ye wala: {{order:p2}}. Koi aur madad?"], { siteUrl: site });
    expect(texts(result)).toEqual(["Ji haan! Yahan se order kar dein: https://huzaifa.pk/product/krt-1?size=S", "Ya ye wala: https://huzaifa.pk/product/ls-9\nKoi aur madad?"]);
    expect(result.links).toEqual(["https://huzaifa.pk/product/krt-1?size=S", "https://huzaifa.pk/product/ls-9"]);
    expect(result.namedProductIds).toEqual([kurta.id, suit.id]);
    expect(result.issues).toEqual([]);
    // A size it doesn't come in: the page opens with none picked.
    expect(texts(compose(["Yahan se: {{order:P1:XL}}"], { siteUrl: site }))).toEqual(["Yahan se: https://huzaifa.pk/product/krt-1"]);
    // The size the customer gave earlier, when the tag leaves it out.
    expect(texts(compose(["Yahan se: {{order:P1}}"], { siteUrl: site, sizeFor: () => choiceFor(sizePicker(kurta)!, "S") }))).toEqual(["Yahan se: https://huzaifa.pk/product/krt-1?size=S"]);
  });

  it("are left out cleanly without the website's address", () => {
    const result = compose(["Ji, S available hai. Yahan se order kar dein: {{order:P1:S}}"]);
    expect(texts(result).join(" ")).not.toMatch(/order kar dein|\{\{|http/);
    expect(result.links).toEqual([]);
  });

  it("aren't repeated under the piece's own card, which ends with the same link", () => {
    const result = compose(["Ji, ye dekhein 👇", "Yahan se order kar dein: {{order:P1:S}}"], { siteUrl: site }, ["P1"]);
    expect(texts(result)).toEqual([expect.stringMatching(/^Ji, ye dekhein 👇\n\n\*Ruby Kurta \(red\)\*[\s\S]*order karein: https:\/\/huzaifa\.pk\/product\/krt-1$/)]);
    expect(result.issues).toEqual([]);
    // Another piece's link stays.
    expect(texts(compose(["Ji 👇", "Ye bhi: {{order:P2}}"], { siteUrl: site }, ["P1"])).at(-1)).toBe("Ye bhi: https://huzaifa.pk/product/ls-9");
  });

  it("never send anyone to order what's sold out or unknown", () => {
    const sold = { ...kurta, variants: [{ size: "S", normalizedSize: "S", stockQty: 0 }] };
    const products = new Map([sold, suit].map((product) => [product.id, product]));
    for (const draft of [["Yahan se order kar dein: {{order:P1}}", "Koi aur madad?"], ["Yahan se order kar dein: {{order:P9}}", "Koi aur madad?"]]) {
      expect(compose(draft, { siteUrl: site, products }).issues.join(" | ")).toContain("sold out or not in the data");
      expect(texts(compose(draft, { siteUrl: site, products }, [], true))).toEqual(["Koi aur madad?"]);
    }
  });
});

describe("typed links", () => {
  it("are sent back for a rewrite with the tags to use, and dropped if the model keeps them", () => {
    const draft = ["Website dekhein: https://huzaifa.pk/product/krt-1", "Koi aur madad?"];
    expect(compose(draft, { siteUrl: site }).issues.join(" | ")).toContain("write {{order:P1}} for the page of item P1, {{catalog}} for the website");
    // Without a website there's nothing to offer instead; the digits in the address are never taken for a price.
    const plain = compose(draft).issues.join(" | ");
    expect(plain).toContain("typed a link or web address; never write links yourself (in");
    expect(plain).not.toContain("price");
    expect(texts(compose(draft, { siteUrl: site }, [], true))).toEqual(["Koi aur madad?"]);
  });

  it("may quote an address the shop published in Shop info, untouched, however it's written", () => {
    const allowedLinks = publishedLinks("Follow us: https://www.instagram.com/huzaifa.collection/ for new arrivals");
    for (const text of ["Naye designs Instagram par: https://instagram.com/huzaifa.collection. Dekhiye ga!", "Naye designs Instagram par: instagram.com/huzaifa.collection. Dekhiye ga!"]) {
      const written = compose([text], { allowedLinks });
      expect(written.issues, text).toEqual([]);
      expect(texts(written), text).toEqual([text]);
    }
  });

  it("catches a bare web address too: WhatsApp makes it a link", () => {
    const allowedLinks = publishedLinks("Follow us: https://www.instagram.com/huzaifa.collection/");
    expect(compose(["Hamari website huzaifacollection.pk hai"], { allowedLinks }).issues.join(" | ")).toContain("typed a link");
    // Ordinary dotted words aren't addresses.
    expect(compose(["Rs.3,200 wala nahi, Co.ord set chahiye?"]).issues.join(" | ")).not.toContain("typed a link");
    expect(compose(["Ye 4.5 meter ka hai.Kaunsa size?"]).issues.join(" | ")).not.toContain("typed a link");
  });

  // Link shorteners and pages the model knows from elsewhere (linktr.ee, youtu.be, bit.ly) were sent cut in two
  // ("linktr. ee/huzaifa"), or left a piece behind ("Video: youtu.").
  it.each(["Hamara page: linktr.ee/huzaifa", "Video: youtu.be/abc123", "Sale details: bit.ly/huz-sale", "Website: huzaifa.info", "Website: https://huzaifa.pk"])(
    "drops the whole sentence of a link the shop never published: %s",
    (typed) => {
      expect(compose([typed]).issues.join(" | ")).toContain("typed a link");
      expect(texts(compose([`${typed}. Wahan sab hai!`, "Koi aur madad?"], {}, [], true))).toEqual(["Wahan sab hai!", "Koi aur madad?"]);
    },
  );

  it("never splits a sentence inside an address", () => {
    const allowedLinks = publishedLinks("Sab links: linktr.ee/huzaifa");
    const written = compose(["Hamara page: linktr.ee/huzaifa. Wahan sab hai!"], { allowedLinks });
    expect(written.issues).toEqual([]);
    expect(texts(written)).toEqual(["Hamara page: linktr.ee/huzaifa. Wahan sab hai!"]);
  });
});

describe("cards with the website", () => {
  it("end with the way to order, after its name with the colour, price and sizes", () => {
    const result = compose(["Ye dekhein 👇"], { siteUrl: site }, ["P1", "P2"]);
    const image = result.actions.find((action) => action.type === "image");
    expect(image?.type === "image" ? image.caption : "").toBe("*Lawn Suit (pink)*\nQeemat: Rs 3,200\nSizes: S\nSize chunein aur order karein: https://huzaifa.pk/product/ls-9");
    expect(texts(result)).toEqual(["Ye dekhein 👇", "*Ruby Kurta (red)*\nQeemat: Rs 3,200\nSizes: S\nSize chunein aur order karein: https://huzaifa.pk/product/krt-1"]);
    expect(result.cardActionIds).toHaveLength(2);
  });

  it("open the page with the customer's size picked, once it's known", () => {
    const result = compose(["Ye dekhein 👇"], { siteUrl: site, sizeFor: (product) => choiceFor(sizePicker(product)!, "S") }, ["P1"]);
    expect(texts(result)[0]).toMatch(/\nS size order karein: https:\/\/huzaifa\.pk\/product\/krt-1\?size=S$/);
  });

  it("say how to order in the reply's language, and never promise a size nobody has checked", () => {
    const unrecorded = item("4", { sku: "HD-1", name: "Zara Hoodie", category: "hoodie", variants: [{ size: "Ask us", normalizedSize: "ASKUS", stockQty: 4 }] });
    const cap = item("5", { sku: "CP-1", name: "Black Cap", category: "cap", variants: [{ size: "Free size", normalizedSize: "FREE", stockQty: 4 }] });
    const gone = item("6", { sku: "GN-1", variants: [{ size: "S", normalizedSize: "S", stockQty: 0 }] });
    const small = choiceFor(sizePicker(kurta)!, "S");
    expect((["en", "roman_ur", "ur"] as const).map((language) => orderLine(kurta, language, site, small))).toEqual([
      "Order size S: https://huzaifa.pk/product/krt-1?size=S",
      "S size order karein: https://huzaifa.pk/product/krt-1?size=S",
      "S سائز آرڈر کریں: https://huzaifa.pk/product/krt-1?size=S",
    ]);
    expect(orderLine(kurta, "en", site)).toBe("Pick your size and order: https://huzaifa.pk/product/krt-1");
    expect(orderLine(unrecorded, "en", site, choiceFor(sizePicker(unrecorded)!, "L"))).toBe("Pick your size and order: https://huzaifa.pk/product/hd-1?size=L");
    expect(orderLine(cap, "roman_ur", site)).toBe("Yahan se order karein: https://huzaifa.pk/product/cp-1");
    expect(orderLine(gone, "en", site)).toBe("https://huzaifa.pk/product/gn-1");
  });

  it("carry no link without the website's address", () => {
    const result = compose(["Ye dekhein 👇"], {}, ["P1"]);
    expect(texts(result)).toEqual(["Ye dekhein 👇\n\n*Ruby Kurta (red)*\nQeemat: Rs 3,200\nSizes: S"]);
  });
});
