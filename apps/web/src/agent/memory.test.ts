import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import {
  cardNameIndex,
  deliveredMessages,
  formatHistory,
  historyFromMessages,
  lastSuggestedProductIds,
  namedInLastWords,
  productsInBotText,
  readCards,
  recentCardProductIds,
  recentlyNamedProductIds,
  shownProductIds,
  wordsOfLastReplies,
  type StoredMessage,
} from "./memory";

const item = (id: string, sku: string, name: string, color: string | null): CatalogItem => ({
  id,
  sku,
  name,
  description: "",
  category: "trouser",
  color,
  material: null,
  styleTags: [],
  aliases: [],
  pricePkr: 2_450,
  createdAt: "2026-11-01T00:00:00Z",
  variants: [{ size: "M", normalizedSize: "M", stockQty: 2 }],
  imagePaths: [],
  aiText: "",
});

// Colours of one design share a name; cards and suggestions tell them apart by the colour in brackets.
const black = item("11111111-1111-4111-8111-111111111111", "HZ602-BLA", "Cambric Straight Trouser", "Black");
const ivory = item("22222222-2222-4222-8222-222222222222", "HZ602-IVO", "Cambric Straight Trouser", "Ivory");
const kurta = item("33333333-3333-4333-8333-333333333333", "HZ101-MAR", "Booti Lawn Kurta", "Maroon");
const shawl = item("44444444-4444-4444-8444-444444444444", "SH-1", "Silk Shawl", null);
const catalog = [black, ivory, kurta, shawl];

let minute = 0;
const row = (direction: StoredMessage["direction"], text: string, extra: Partial<StoredMessage> = {}): StoredMessage => ({
  id: `m${++minute}`,
  direction,
  source: direction === "inbound" ? "customer" : "agent",
  contentType: "text",
  text,
  mediaPath: null,
  occurredAt: `2026-12-06T10:${String(minute).padStart(2, "0")}:00.000Z`,
  ...extra,
});

describe("productsInBotText", () => {
  it("reads the pieces a message of ours shows, by the page's link first: a name may be several colours", () => {
    const card = "*Cambric Straight Trouser*\nQeemat: Rs 2,450\nSize chunein aur order karein: https://shop.pk/product/hz602-ivo?size=M";
    expect(productsInBotText(card, catalog)).toEqual([ivory.id]);
    expect(productsInBotText("*Cambric Straight Trouser (Black)*\nQeemat: Rs 2,450", catalog)).toEqual([black.id]);
    expect(productsInBotText("Ye bhi pasand aa sakte hain:\n• Silk Shawl – Rs 2,450\n• Booti Lawn Kurta (Maroon) – Rs 2,450", catalog)).toEqual([shawl.id, kurta.id]);
    expect(productsInBotText("Ji, kaunsa size chahiye?", catalog)).toEqual([]);
  });

  it("tells the piece the last reply's words are about from its cards and suggestions", () => {
    const reply = [row("inbound", "salam"), row("outbound", "*Silk Shawl*\nQeemat: Rs 2,450"), row("outbound", "Ye bhi:\n• Booti Lawn Kurta (Maroon) – Rs 2,450"), row("outbound", "*Cambric Straight Trouser (Ivory)* mein M available hai. Order kar dein?")];
    expect([...namedInLastWords(reply, catalog)]).toEqual([ivory.id]);
    expect([...recentlyNamedProductIds([row("inbound", "salam"), row("outbound", "Yahan order karein: https://shop.pk/product/sh-1")], catalog)]).toEqual([shawl.id]);
  });
});

describe("cardNameIndex", () => {
  it("names each product by its card's first line, and by its plain name only when no other product has it", () => {
    const index = cardNameIndex(catalog);
    expect(index.get("Cambric Straight Trouser (Black)")).toBe(black.id);
    expect(index.get("Cambric Straight Trouser (Ivory)")).toBe(ivory.id);
    expect(index.has("Cambric Straight Trouser")).toBe(false);
    // Cards sent before colours were added to them still count.
    expect(index.get("Booti Lawn Kurta")).toBe(kurta.id);
    expect(index.get("Booti Lawn Kurta (Maroon)")).toBe(kurta.id);
    expect(index.get("Silk Shawl")).toBe(shawl.id);
  });
});

describe("a numbered list of pieces", () => {
  const list = [
    "Ji, ye dekhein 👇",
    "1. *Silk Shawl*\nQeemat: Rs 2,450\nSizes: M\nhttps://huzaifa.pk/product/sh-1",
    "2. *Cambric Straight Trouser (Ivory)*\nQeemat: Rs 2,450\nSizes: M\nhttps://huzaifa.pk/product/hz602-ivo",
    "Link khol kar size chunein aur order karein.",
    "Trouser collection dekhein: https://huzaifa.pk/?category=trouser",
  ].join("\n\n");

  it("is read back as the words before it, its pieces and what stands below", () => {
    expect(readCards(list)).toEqual({
      words: "Ji, ye dekhein 👇",
      cards: [expect.stringMatching(/^1\. \*Silk Shawl\*/), expect.stringMatching(/^2\. \*Cambric/)],
      below: "Link khol kar size chunein aur order karein.\n\nTrouser collection dekhein: https://huzaifa.pk/?category=trouser",
      numbered: true,
    });
    expect(readCards("Ji, *Silk Shawl* available hai.")).toEqual({ words: "Ji, *Silk Shawl* available hai.", cards: [], below: "", numbered: false });
    expect(readCards("*Silk Shawl*\nPrice: Rs 2,450").numbered).toBe(false);
  });

  it("shows its pieces in their order", () => {
    const history = [row("inbound", "kuch dikhao"), row("outbound", list)];
    const index = cardNameIndex(catalog);
    expect(shownProductIds(history, index)).toEqual([shawl.id, ivory.id]);
    // Newest first, so the list reads from its end.
    expect([...recentCardProductIds(history, index)]).toEqual([ivory.id, shawl.id]);
    expect(productsInBotText(list, catalog)).toEqual([shawl.id, ivory.id]);
  });

  it("tells pieces of one name apart by their page, else their price", () => {
    const [cheap, dear] = [{ ...shawl, id: "c", sku: "SH-2", pricePkr: 1_500 }, { ...shawl, id: "d", sku: "SH-3", pricePkr: 9_000 }];
    const index = cardNameIndex([shawl, cheap, dear]);
    const read = (card: string) => shownProductIds([row("outbound", card)], index);
    expect(read("*Silk Shawl*\nQeemat: Rs 1,500\nSizes: M")).toEqual(["c"]);
    expect(read("*Silk Shawl*\nQeemat: Rs 9,000\nSizes: M")).toEqual(["d"]);
    expect(read("*Silk Shawl*\nQeemat: Rs 1,500\nhttps://huzaifa.pk/product/sh-3?size=M")).toEqual(["d"]);
    expect([...recentlyNamedProductIds([row("inbound", "shawl?"), row("outbound", "*Silk Shawl*\nQeemat: Rs 1,500")], [shawl, cheap, dear])]).toEqual(["c"]);
  });

  it("is short in the history for the model, and only its words count as what the bot said", () => {
    const history = [row("inbound", "kuch dikhao"), row("outbound", list)];
    expect(formatHistory(historyFromMessages(history))).toBe("Customer: kuch dikhao\nYou: Ji, ye dekhein 👇 [product list: 1. *Silk Shawl*; 2. *Cambric Straight Trouser (Ivory)*]");
    expect(wordsOfLastReplies(history, 1)).toEqual(["Ji, ye dekhein 👇"]);
  });
});

describe("recentCardProductIds", () => {
  it("recognises cards that name the colour, list other colours and end with the product's page", () => {
    const history = [
      row("inbound", "trouser?"),
      row("outbound", "Ye dekhein 👇"),
      row(
        "outbound",
        [
          "*Cambric Straight Trouser (Black)*\nQeemat: Rs 2,450\nSizes: M\nAur colours: Ivory\nhttps://huzaifa.pk/product/hz602-bla",
          "*Silk Shawl*\nQeemat: Rs 2,450\nSizes: M\nhttps://huzaifa.pk/product/sh-1",
        ].join("\n\n"),
      ),
      row("outbound", "*Booti Lawn Kurta (Maroon)*\nQeemat: Rs 2,450\nSizes: M\nhttps://huzaifa.pk/product/hz101-mar", { contentType: "image", mediaPath: `products/${kurta.id}/a.jpg` }),
      row("inbound", "yehi dekha do then"),
    ];
    expect(recentCardProductIds(history, cardNameIndex(catalog))).toEqual(new Set([black.id, shawl.id, kurta.id]));
  });
});

describe("recentlyNamedProductIds", () => {
  const suggestion = "Ye bhi pasand aa sakte hain:\n• Booti Lawn Kurta (Maroon) – Rs 2,450 – https://huzaifa.pk/product/hz101-mar\n• Silk Shawl – Rs 2,450";

  it("finds cards, bold names and the suggestion list in the bot's last replies", () => {
    const history = [
      row("inbound", "trouser?"),
      row("outbound", "*Cambric Straight Trouser (Ivory)* bhi hai 👇"),
      row("outbound", suggestion),
      row("inbound", "ok"),
    ];
    expect(recentlyNamedProductIds(history, catalog)).toEqual(new Set([ivory.id, kurta.id, shawl.id]));
  });

  it("counts a plain name shared by several colours for all of them", () => {
    const history = [row("inbound", "trouser?"), row("outbound", "*Cambric Straight Trouser* available hai"), row("inbound", "ok")];
    expect(recentlyNamedProductIds(history, catalog)).toEqual(new Set([black.id, ivory.id]));
  });

  it("looks only at the bot's own last replies, not the owner's or older ones", () => {
    const history = [
      row("inbound", "shawl?"),
      row("outbound", "*Silk Shawl* hai"),
      row("inbound", "trouser?"),
      row("outbound", "*Cambric Straight Trouser (Black)* dekhein"),
      row("outbound", "*Booti Lawn Kurta* bhi hai", { source: "human" }),
      row("inbound", "ok"),
    ];
    expect(recentlyNamedProductIds(history, catalog, 1)).toEqual(new Set([black.id]));
    expect(recentlyNamedProductIds(history, catalog, 2)).toEqual(new Set([black.id, shawl.id]));
  });
});

describe("lastSuggestedProductIds", () => {
  const suggestion = "Ye bhi pasand aa sakte hain:\n• Booti Lawn Kurta (Maroon) – Rs 2,450 – https://huzaifa.pk/product/hz101-mar\n• Silk Shawl – Rs 2,450";

  it("lists the pieces the bot's last reply suggested, in order", () => {
    const history = [row("inbound", "trouser?"), row("outbound", "*Cambric Straight Trouser (Black)*", { contentType: "image" }), row("outbound", suggestion), row("inbound", "inki pics bhejo")];
    expect(lastSuggestedProductIds(history, catalog)).toEqual([kurta.id, shawl.id]);
  });

  it("finds none once another reply came after the list", () => {
    const history = [row("inbound", "trouser?"), row("outbound", suggestion), row("inbound", "ok"), row("outbound", "*Silk Shawl* hai"), row("inbound", "inki pics bhejo")];
    expect(lastSuggestedProductIds(history, catalog)).toEqual([]);
  });
});

describe("chat history for the model", () => {
  it("shows where a link was without its address, so the model has nothing to copy", () => {
    const history = [
      row("outbound", "*Silk Shawl*\nQeemat: Rs 2,450\nhttps://huzaifa.pk/product/sh-1", { contentType: "image", mediaPath: `products/${shawl.id}/a.jpg` }),
      row("outbound", "Poora catalog yahan dekhein: https://huzaifa.pk/"),
    ];
    expect(formatHistory(historyFromMessages(history))).toBe("You: [product photo] *Silk Shawl* | Qeemat: Rs 2,450 | [link]\nYou: Poora catalog yahan dekhein: [link]");
  });
});

describe("deliveredMessages", () => {
  it("keeps only what reached the customer: never a failed message, nor one an earlier turn left pending", () => {
    const history = [
      row("inbound", "jeans hai?"),
      row("outbound", "Jeans abhi nahi hain, ye dekhein 👇", { deliveryState: "failed" }),
      row("outbound", "*Cambric Straight Trouser (Black)*\nQeemat: Rs 2,450", { contentType: "image", mediaPath: `products/${black.id}/a.jpg`, deliveryState: "pending" }),
      row("outbound", "*Silk Shawl*\nQeemat: Rs 2,450", { deliveryState: "failed" }),
      row("outbound", "Ji, main dekh ke batata hoon", { source: "human", deliveryState: "sent" }),
      row("outbound", "Koi pasand aye to bata dein.", { deliveryState: "sent" }),
      // No state recorded.
      row("outbound", "Walaikum assalam!", { deliveryState: null }),
      row("inbound", "Yehi dekha do"),
    ];
    const delivered = deliveredMessages(history);
    expect(delivered.map((message) => message.text)).toEqual(["jeans hai?", "Ji, main dekh ke batata hoon", "Koi pasand aye to bata dein.", "Walaikum assalam!", "Yehi dekha do"]);
    // A card or name that never arrived is neither a card just sent nor a product the bot named.
    expect(recentCardProductIds(delivered, cardNameIndex(catalog))).toEqual(new Set());
    expect(recentlyNamedProductIds(delivered, catalog)).toEqual(new Set());
    expect(formatHistory(historyFromMessages(delivered, history.at(-1)!.id))).not.toMatch(/Jeans abhi|Cambric|Silk Shawl/);
  });
});

describe("historyFromMessages", () => {
  it("leaves out an account the team typed, also in a message of its own, and keeps a tracking number", () => {
    const team = (text: string) => row("outbound", text, { source: "human" });
    const rows = [team("Meezan Bank"), team("0123 0456 7890 1"), row("inbound", "ok"), team("Tracking ID 772345678901")];
    expect(historyFromMessages(rows).map(({ text }) => text)).toEqual(["Meezan Bank", "[account number]", "ok", "Tracking ID 772345678901"]);
  });
});
