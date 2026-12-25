import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { styleIndex } from "../catalog/styles";
import { asksAgain, asksToSeeAgain, asksToSeeProduct, composeReply, createProductRefs, refFor, type ComposeInput, type DraftReply } from "./compose";
import { recentCardProductIds, type StoredMessage } from "./memory";

// Lessons from a real chat: a one-product catalog, the customer said no to it several times, and the bot sent the
// same card every turn; and "L hai, XL nahi" lost the whole answer to the size checker.

const kurta: CatalogItem = {
  id: "22222222-2222-4222-8222-222222222222",
  sku: "KRT-1",
  name: "Emerald Lawn Kurta",
  description: "",
  category: "kurta",
  color: "green",
  material: "lawn",
  styleTags: [],
  aliases: [],
  pricePkr: 4500,
  createdAt: "2026-09-01T00:00:00Z",
  variants: [
    { size: "S", normalizedSize: "S", stockQty: 2 },
    { size: "L", normalizedSize: "L", stockQty: 1 },
  ],
  imagePaths: [],
  aiText: "",
};

function compose(input: Partial<ComposeInput> & Pick<ComposeInput, "draft">, sanitize = false) {
  const refs = createProductRefs();
  refFor(refs, kurta);
  return composeReply({ chatId: "c@c.us", refs, products: new Map([[kurta.id, kurta]]), publicUrl: (path) => `https://x/${path}`, ...input }, { sanitize });
}

const texts = (result: ReturnType<typeof compose>) => result.actions.map((action) => (action.type === "text" ? action.text : `[card ${action.caption}]`));

describe("repeated product cards", () => {
  const recentCards = new Set([kurta.id]);

  it("doesn't send a card the customer saw in the last replies, and drops the arrow pointing at it", () => {
    const result = compose({
      draft: { language: "roman_ur", messages: ["Ye green wala kurta hai agar pasand aaye 👇", "Koi aur colour chahiye?"], showProducts: ["P1"] },
      recentCards,
      customerText: "nai chaiye ye wala",
    });
    expect(texts(result)).toEqual(["Ye green wala kurta hai agar pasand aaye", "Koi aur colour chahiye?"]);
    expect(result.shownProductIds).toEqual([]);
    expect(result.issues).toEqual([]);
  });

  it("sends it again when they ask for the photo or price", () => {
    for (const customerText of ["pic bhejo dobara", "price kya hai?", "ye dikhao", "قیمت؟"]) {
      const result = compose({ draft: { language: "roman_ur", messages: ["Ye dekhein 👇"], showProducts: ["P1"] }, recentCards, customerText });
      expect(result.shownProductIds, customerText).toEqual([kurta.id]);
    }
    expect(asksToSeeProduct("Koi bhi nai")).toBe(false);
  });

  it("holds it back when they ask for more, other pieces or the website, but not for its own link", () => {
    const draft: DraftReply = { language: "roman_ur", messages: ["Ye dekhein 👇", "Koi khaas rang chahiye?"], showProducts: ["P1"] };
    for (const customerText of ["show me more", "aur dikhao", "send more pics", "naye designs dikhao", "send me the website link", "catalog bhej do"]) {
      const result = compose({ draft, recentCards, customerText });
      expect(result.shownProductIds, customerText).toEqual([]);
      expect(texts(result), customerText).toEqual(["Koi khaas rang chahiye?"]);
    }
    // Its card ends with its page; and "ek baar aur" means once more.
    for (const customerText of ["iska link bhej do", "ek baar aur dikha do"]) {
      expect(compose({ draft, recentCards, customerText }).shownProductIds, customerText).toEqual([kurta.id]);
    }
  });

  it("keeps the card when it would be the whole reply", () => {
    const result = compose({ draft: { language: "roman_ur", messages: [], showProducts: ["P1"] }, recentCards, customerText: "hmm" });
    expect(result.shownProductIds).toEqual([kurta.id]);
  });

  it("never leaves a line promising a card that doesn't go", () => {
    const result = compose({ draft: { language: "en", messages: ["Here it is 👇", "Which size do you need?"], showProducts: ["P1"] }, recentCards, customerText: "ok" });
    expect(texts(result)).toEqual(["Which size do you need?"]);
    expect(result.shownProductIds).toEqual([]);
    // When that line is the whole reply, the card goes after all.
    const alone = compose({ draft: { language: "roman_ur", messages: ["Ji, ye raha 👇"], showProducts: ["P1"] }, recentCards, customerText: "hmm" });
    expect(alone.shownProductIds).toEqual([kurta.id]);
    expect(texts(alone)[0]).toBe("Ji, ye raha 👇\n\n*Emerald Lawn Kurta (green)*\nQeemat: Rs 4,500\nSizes: S, L");
  });

  it("sends again the card of a product the customer names by its code", () => {
    // The website's chat button, for the product whose card just went out.
    const customerText = "Assalam o Alaikum, I have a question about Emerald Lawn Kurta (green), code KRT-1. https://huzaifa.pk/product/krt-1";
    const draft: DraftReply = { language: "en", messages: ["Here it is 👇", "Which size do you need?"], showProducts: ["P1"] };
    const result = compose({ draft, recentCards, customerText, requested: new Set([kurta.id]) });
    expect(result.shownProductIds).toEqual([kurta.id]);
    expect(texts(result)[0]).toBe("Here it is 👇\n\n*Emerald Lawn Kurta (green)*\nPrice: Rs 4,500\nSizes: S, L");
  });

  it("finds photo and text cards in the bot's last two replies only", () => {
    const at = (minute: number) => `2026-10-06T10:${String(minute).padStart(2, "0")}:00.000Z`;
    const message = (minute: number, direction: StoredMessage["direction"], text: string, extra: Partial<StoredMessage> = {}): StoredMessage => ({
      id: `m${minute}`,
      direction,
      source: direction === "inbound" ? "customer" : "agent",
      contentType: "text",
      text,
      mediaPath: null,
      occurredAt: at(minute),
      ...extra,
    });
    const older = "33333333-3333-4333-8333-333333333333";
    const photo = "44444444-4444-4444-8444-444444444444";
    const byName = new Map([
      [kurta.name, kurta.id],
      ["Old Shawl", older],
    ]);
    const history = [
      message(1, "inbound", "shawl?"),
      message(2, "outbound", "*Old Shawl*\nQeemat: Rs 2,000\nSizes: Free"),
      message(3, "inbound", "kurta?"),
      message(4, "outbound", "Ye dekhein 👇"),
      message(5, "outbound", "*Emerald Lawn Kurta*\nQeemat: Rs 4,500\nSizes: S, L", {}),
      message(6, "inbound", "aur?"),
      message(7, "outbound", "*Black Abaya*\nQeemat: Rs 6,000", { contentType: "image", mediaPath: `products/${photo}/a.jpg` }),
      message(8, "inbound", "nai chaiye"),
    ];
    expect(recentCardProductIds(history, byName)).toEqual(new Set([photo, kurta.id]));
    expect(recentCardProductIds(history, byName, 3)).toEqual(new Set([photo, kurta.id, older]));
  });
});

describe("products named in the text", () => {
  it("are reported, so the suggestions after the cards don't name them again", () => {
    const ruby: CatalogItem = { ...kurta, id: "88888888-8888-4888-8888-888888888888", sku: "RBY-1", name: "Ruby Kurta", color: "red" };
    const refs = createProductRefs();
    const [p1, p2] = [refFor(refs, ruby), refFor(refs, kurta)];
    const result = composeReply({
      draft: { language: "roman_ur", messages: [`{{product:${p1}}} mein {{size:${p1}:L}} 👇`, `Lekin {{product:${p2}}} mein {{size:${p2}:L}}.`], showProducts: [p1] },
      chatId: "c@c.us",
      refs,
      products: new Map([ruby, kurta].map((product) => [product.id, product])),
      publicUrl: (path) => `https://x/${path}`,
    });
    expect(result.shownProductIds).toEqual([ruby.id]);
    expect(result.namedProductIds).toEqual([ruby.id, kurta.id]);
  });
});

describe("untagged size claims", () => {
  it("tells the rewrite which size to tag", () => {
    const result = compose({ draft: { language: "roman_ur", messages: ["{{size:P1:L}}, lekin XL size mein nahi hai."], showProducts: [] } });
    expect(result.issues.join(" | ")).toContain("size XL without a tag: write {{size:P1:XL}}");
  });

  it("keeps the tagged clause when only the untagged one breaks the rule", () => {
    const result = compose({ draft: { language: "roman_ur", messages: ["{{size:P1:L}}, lekin XL size mein nahi hai.", "Order karna hai?"], showProducts: [] } }, true);
    expect(texts(result)).toEqual(["*Emerald Lawn Kurta* mein L size available hai.", "Order karna hai?"]);
  });

  it("never leaves a bare yes behind when the claim it agreed to is cut", () => {
    for (const sentence of ["Ji haan, M size available hai.", "Ji haan, mil jayega, M size available hai.", "Good news, M size available hai!"]) {
      const result = compose({ draft: { language: "roman_ur", messages: [sentence, "Order karna hai?"], showProducts: [] } }, true);
      expect(texts(result), sentence).toEqual(["Order karna hai?"]);
    }
  });

  it("still drops a sentence that invents a price, even next to a size fact", () => {
    const result = compose({ draft: { language: "roman_ur", messages: ["{{size:P1:L}}, aur ye 4500 ka hai.", "Order karna hai?"], showProducts: [] } }, true);
    expect(texts(result)).toEqual(["Order karna hai?"]);
  });
});

// The owner's live test: no jeans in stock, so the bot sent three cards all captioned "*Cambric Straight Trouser*"
// (HZ602-BLA Black, -IVO Ivory, -WHI White), then wrote "Aap *Cambric Straight Trouser*, *Cambric Straight Trouser* aur
// *Cambric Straight Trouser* ki baat kar rahe hain?".
describe("colours of one design", () => {
  const trouser = (id: string, sku: string, color: string): CatalogItem => ({
    ...kurta,
    id,
    sku,
    name: "Cambric Straight Trouser",
    category: "trouser",
    color,
    material: "cambric",
    pricePkr: 2450,
    imagePaths: [`products/${id}/a.jpg`],
  });
  const black = trouser("55555555-5555-4555-8555-555555555555", "HZ602-BLA", "Black");
  const ivory = trouser("66666666-6666-4666-8666-666666666666", "HZ602-IVO", "Ivory");
  const white = trouser("77777777-7777-4777-8777-777777777777", "HZ602-WHI", "White");
  const all = [black, ivory, white];
  const run = (draft: DraftReply, customerText: string, extra: Partial<ComposeInput> = {}) => {
    const refs = createProductRefs();
    for (const product of all) refFor(refs, product);
    return composeReply({
      draft,
      chatId: "c@c.us",
      refs,
      products: new Map(all.map((product) => [product.id, product])),
      publicUrl: (path) => `https://x/${path}`,
      styles: styleIndex(all),
      customerText,
      ...extra,
    });
  };
  const captions = (result: ReturnType<typeof run>) => result.actions.flatMap((action) => (action.type === "image" ? [action.caption ?? ""] : []));
  const allThree = (language: DraftReply["language"], messages = ["Jeans abhi nahi hain, ye trousers dekhein 👇"]): DraftReply => ({ language, messages, showProducts: ["P1", "P2", "P3"] });

  it("sends one card per design, named with its colour, listing the other colours in stock", () => {
    const result = run(allThree("roman_ur"), "jeans hai?");
    expect(captions(result)).toEqual(["*Cambric Straight Trouser (Black)*\nQeemat: Rs 2,450\nSizes: S, L\nAur colours: Ivory, White"]);
    expect(result.shownProductIds).toEqual([black.id]);
    expect(captions(run(allThree("en"), "jeans?"))[0]).toContain("\nAlso in: Ivory, White");
    expect(captions(run(allThree("ur"), "جینز ہے؟"))[0]).toContain("\nدوسرے رنگ: Ivory, White");
  });

  it("names the colours apart when the model writes the product names", () => {
    const result = run(allThree("roman_ur", ["Aap {{product:P1}}, {{product:P2}} aur {{product:P3}} mein se kaunsa dekhna chahenge?"]), "jeans hai?");
    expect(texts(result)[0]).toBe(
      "Aap *Cambric Straight Trouser (Black)*, *Cambric Straight Trouser (Ivory)* aur *Cambric Straight Trouser (White)* mein se kaunsa dekhna chahenge?",
    );
  });

  it("cards each colour the customer named, or every colour when they ask for all", () => {
    const named = run(allThree("roman_ur"), "black aur white dono dikhao");
    expect(named.shownProductIds).toEqual([black.id, white.id]);
    expect(captions(named)[0]).toContain("Aur colours: Ivory");
    expect(captions(named)[1]).not.toContain("Aur colours");
    const every = run(allThree("roman_ur"), "saare colours dikhao");
    expect(every.shownProductIds).toEqual([black.id, ivory.id, white.id]);
    expect(captions(every).join("\n")).not.toContain("Aur colours");
  });

  it("passes over a colour whose card just went out, to the next one asked for", () => {
    // Black went out last turn; to "koi aur colour hai?" the model shows Black again, and Ivory.
    const draft: DraftReply = { language: "roman_ur", messages: ["Ji, Ivory bhi hai 👇"], showProducts: ["P1", "P2"] };
    const result = run(draft, "koi aur colour hai?", { recentCards: new Set([black.id]) });
    expect(result.shownProductIds).toEqual([ivory.id]);
    expect(captions(result)).toEqual(["*Cambric Straight Trouser (Ivory)*\nQeemat: Rs 2,450\nSizes: S, L\nAur colours: Black, White"]);
    expect(texts(result)[0]).toBe("Ji, Ivory bhi hai 👇");
  });

  it("cards each colour the customer named by its code", () => {
    const draft: DraftReply = { language: "roman_ur", messages: ["Ji, ye dekhein 👇"], showProducts: ["P1", "P2"] };
    const result = run(draft, "HZ602-BLA aur HZ602-IVO dono dikhao", { requested: new Set([black.id, ivory.id]) });
    expect(result.shownProductIds).toEqual([black.id, ivory.id]);
    expect(captions(result)[0]).toContain("Aur colours: White");
    expect(captions(result)[1]).not.toContain("Aur colours");
  });
});

// Right after those cards the customer wrote "Yehi dekha do then" ("show me these then") and the bot answered "Yeh upar
// bhej diye hain bhai 👇" ("they're sent above").
describe("seeing the cards again", () => {
  it("knows a request for the items just shown, and one for something else", () => {
    for (const text of [
      "Yehi dekha do then",
      "yehi dikha do",
      "inko dobara bhejo",
      "show me these",
      "send them again",
      "show them once more",
      "ek baar aur dikha do",
      "inki pics bhejo",
      "pics bhejo",
      "pic bhej do",
      "send pics",
      "یہی دکھا دو",
    ]) {
      expect(asksToSeeAgain(text), text).toBe(true);
    }
    for (const text of ["Ye nahi, kuch aur dikhao", "show me something else", "nai chaiye ye wala", "kurta hai?", "ok"]) {
      expect(asksToSeeAgain(text), text).toBe(false);
    }
  });

  // The review's cases: more, new or other pieces, the website, a size chart, a photo of it worn: not the same cards.
  it.each([
    "show me",
    "show me more",
    "show more",
    "send more pics",
    "show me more designs",
    "aur dikhao",
    "dikhao aur",
    "kuch aur dikhao",
    "zyada pics bhejo",
    "naye designs dikhao",
    "send me the website link",
    "send the catalog",
    "show me your website",
    "website ka link bhej do",
    "maine ye dekha tha website pe",
    "ye link dobara bhejo",
    "inka size chart bhej do",
    "can you show it on a model?",
  ])("doesn't take %j for the same cards again", (text) => {
    expect(asksToSeeAgain(text)).toBe(false);
  });

  it("tells a request to see them again from one to see them at all", () => {
    for (const text of ["inko dobara bhejo", "send them again", "phir se dikhao", "ek baar aur dikha do", "show them once more", "دوبارہ بھیجیں"]) expect(asksAgain(text), text).toBe(true);
    for (const text of ["inki pics bhejo", "yehi dikha do", "show me these", "pics bhejo"]) expect(asksAgain(text), text).toBe(false);
  });

  const recentCards = new Set([kurta.id]);
  const asked = { recentCards, customerText: "Yehi dekha do then", resend: true };

  it("sends a card already shown again", () => {
    const result = compose({ draft: { language: "roman_ur", messages: ["Ji zaroor, ye dobara dekhein 👇"], showProducts: ["P1"] }, ...asked });
    expect(result.shownProductIds).toEqual([kurta.id]);
    expect(result.issues).toEqual([]);
  });

  it("never points upward instead of sending them", () => {
    const draft = { language: "roman_ur" as const, messages: ["Yeh upar bhej diye hain bhai 👇"], showProducts: [] };
    expect(compose({ draft, ...asked }).issues.join(" | ")).toContain("said the items are above or already sent");
    // A rewrite that still points up sends nothing; the rules then send the cards themselves.
    expect(compose({ draft, ...asked }, true).actions).toEqual([]);
    // "Upar" is an ordinary word when nobody asked to see anything again.
    expect(compose({ draft: { language: "roman_ur", messages: ["Upar wala design bhi hai"], showProducts: [] } }).issues).toEqual([]);
  });
});
