import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { choiceFor, sizePicker } from "../storefront/sizes";
import { composeReply, createProductRefs, refFor, type ComposeInput } from "./compose";
import { hoodie, item, jeans, plainHoodie } from "./test-chat";

// Pieces without a photo go out in one message: numbered, so "2" names the second, with what is the same for all of
// them said once below.

const gap = item("88888888-8888-4888-8888-888888888888", "Gap Hoodie", "hoodie", ["Ask us"]);
const cap = item("99999999-9999-4999-8999-999999999999", "Black Cap", "cap", ["Free size"]);
const site = "https://huzaifa.pk";
const page = (product: CatalogItem) => `${site}/product/${product.sku.toLowerCase()}`;

function send(products: CatalogItem[], messages: string[], extra: Partial<ComposeInput> = {}, language: "en" | "roman_ur" | "ur" = "roman_ur") {
  const refs = createProductRefs();
  const showProducts = products.map((product) => refFor(refs, product));
  const result = composeReply({ draft: { language, messages, showProducts }, chatId: "c", refs, products: new Map(products.map((product) => [product.id, product])), publicUrl: (path) => `https://cdn/${path}`, siteUrl: site, ...extra });
  expect(result.issues).toEqual([]);
  return { ...result, sent: result.actions.map((action) => (action.type === "text" ? action.text : `[photo] ${action.caption}`)) };
}

describe("pieces without a photo", () => {
  it("go out as one numbered list under the words that point at them", () => {
    const { sent, shownProductIds, cardActionIds } = send([hoodie, jeans], ["Ji, ye dekhein 👇", "Koi pasand aye to bata dein."]);
    expect(sent).toEqual([
      `Ji, ye dekhein 👇\n\n1. *BDG Hoodie*\nQeemat: Rs 2,500\nSizes: S, M, L, XL\n${page(hoodie)}\n\n2. *Levi's 511 Black Jeans*\nQeemat: Rs 2,500\nSizes: 30, 32, 34\n${page(jeans)}\n\nLink khol kar size chunein aur order karein.`,
      "Koi pasand aye to bata dein.",
    ]);
    expect(shownProductIds).toEqual([hoodie.id, jeans.id]);
    expect(cardActionIds).toHaveLength(1);
  });

  it("say once, below the list, that nobody recorded their sizes, unless the reply asks for the size itself", () => {
    const [list] = send([plainHoodie, gap], ["Here you go 👇", "Which one do you like?"], {}, "en").sent;
    expect(list).toBe(`Here you go 👇\n\n1. *Zara Hoodie*\nPrice: Rs 2,500\n${page(plainHoodie)}\n\n2. *Gap Hoodie*\nPrice: Rs 2,500\n${page(gap)}\n\nAll in stock. Tell us your size here, or open a link to pick it and order.`);
    expect(send([plainHoodie, gap], ["Here you go 👇", "Which size do you wear?"], {}, "en").sent[0]).toMatch(/\n\nAll in stock\. Open a link to pick your size and order\.$/);
    // Without a website there's nothing to open.
    expect(send([plainHoodie, gap], ["Ye dekhein 👇", "Koi pasand aye?"], { siteUrl: undefined }).sent[0]).toBe(
      "Ye dekhein 👇\n\n1. *Zara Hoodie*\nQeemat: Rs 2,500\n\n2. *Gap Hoodie*\nQeemat: Rs 2,500\n\nYe sab stock mein hain. Apna size bata dein, hum check kar lenge.",
    );
  });

  it("have the customer's size picked on every page, and never promise one nobody checked", () => {
    const sizeFor = (product: CatalogItem) => choiceFor(sizePicker(product)!, "L");
    const [list] = send([plainHoodie, gap], ["Ye dekhein 👇"], { sizeFor }).sent;
    expect(list).toContain(`${page(plainHoodie)}?size=L\n`);
    expect(list).toMatch(/\n\nYe sab stock mein hain\. Link khol kar L size mein order karein, size hum check kar lenge\.$/);
    expect(send([hoodie, { ...hoodie, id: gap.id, sku: "HD2", name: "Puma Hoodie" }], ["Ye dekhein 👇"], { sizeFor }).sent[0]).toMatch(/\n\nLink khol kar L size mein order karein\.$/);
  });

  it("each keep their own way to order when it isn't the same for all", () => {
    const [list] = send([hoodie, cap], ["Ye dekhein 👇"]).sent;
    expect(list).toContain(`Size chunein aur order karein: ${page(hoodie)}`);
    expect(list).toContain(`Yahan se order karein: ${page(cap)}`);
    expect(list).not.toContain("Link khol kar");
  });

  it("follow the photo cards without numbers, which would count wrong", () => {
    const pictured = { ...hoodie, imagePaths: [`products/${hoodie.id}/a.jpg`] };
    const { sent } = send([plainHoodie, pictured, gap], ["Ye dekhein 👇"]);
    expect(sent.map((text) => text.split("\n")[0])).toEqual(["Ye dekhein 👇", "[photo] *BDG Hoodie*", "*Zara Hoodie*"]);
    expect(sent[2]).not.toMatch(/^\d\./m);
  });

  it("stand before what the same message goes on to say", () => {
    const { sent } = send([hoodie, jeans], ["Ji, ye dekhein 👇 Aap ka size kya hai?"]);
    expect(sent[0]).toMatch(/^Ji, ye dekhein 👇\n\n1\. \*BDG Hoodie\*/);
    expect(sent.at(-1)).toBe("Aap ka size kya hai?");
  });
});

describe("the words that point at the list without an arrow", () => {
  const placed = (messages: string[], language: "en" | "roman_ur" = "roman_ur") => send([hoodie, gap], messages, {}, language).sent.map((text) => text.replace(/1\. [^]*?(?=\n\n(?:Open|Link)[^\n]*$)[^]*$/, "[list]"));

  it("keep it below them, and what they go on to say below that", () => {
    expect(placed(["Hello! I'm the shop's assistant.", "Here are some hoodies. Which one do you like?"], "en")).toEqual(["Hello! I'm the shop's assistant.", "Here are some hoodies.\n\n[list]", "Which one do you like?"]);
    expect(placed(["Walaikum assalam!", "Ji, ye hoodies available hain. Kaunsa pasand aya?"])).toEqual(["Walaikum assalam!", "Ji, ye hoodies available hain.\n\n[list]", "Kaunsa pasand aya?"]);
    expect(placed(["Ye dekhein", "Kaunsa pasand aya?"])).toEqual(["Ye dekhein\n\n[list]", "Kaunsa pasand aya?"]);
  });

  it("aren't cut at a dot in a name, and with none it stands below the first message", () => {
    expect(placed(["Here are S. Oliver and N.s.r pieces. Which one?"], "en")).toEqual(["Here are S. Oliver and N.s.r pieces.\n\n[list]", "Which one?"]);
    expect(placed(["Ji zaroor!", "Kaunsa pasand aya?"])).toEqual(["Ji zaroor!\n\n[list]", "Kaunsa pasand aya?"]);
  });
});

describe("kids' pieces nobody recorded the sizes of", () => {
  const [boys, kids] = [item("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Boys Sweater", "sweater", ["Ask us"]), item("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "Kids Jacket", "jacket", ["Ask us"])];

  it("ask for the child's age, on one card and once below a list", () => {
    expect(send([boys], ["Ye dekhein 👇"]).sent[0]).toContain("Sizes: bachay ki age batayein, hum check karenge");
    const [list] = send([boys, kids], ["Ye dekhein 👇", "Koi pasand aye to bata dein."]).sent;
    expect(list).toMatch(/\n\nYe sab stock mein hain\. Bachay ki age yahan bata dein, ya link khol kar size chunein aur order karein\.$/);
    expect(list).not.toMatch(/Sizes:/);
    expect(send([boys, kids], ["Here you go 👇", "Which one do you like?"], { siteUrl: undefined }, "en").sent[0]).toMatch(/\n\nAll in stock\. Tell us the child's age and we'll check the size\.$/);
    // Next to an adult's piece each says its own.
    expect(send([boys, plainHoodie], ["Ye dekhein 👇", "Koi pasand aye to bata dein."]).sent[0]).not.toContain("Bachay ki age yahan");
  });

  it("have the size of the child's age picked on their page", () => {
    const sizeFor = (product: CatalogItem) => choiceFor(sizePicker(product)!, "8Y");
    expect(send([boys, kids], ["Ye dekhein 👇"], { sizeFor }).sent[0]).toMatch(/\/product\/aaaaa\?size=7-8-years[^]*Ye sab stock mein hain\. Link khol kar 7-8 years size mein order karein, size hum check kar lenge\.$/);
  });

  it("answer an age with the size that covers it, never with 1-2 years for twelve", () => {
    const toddler = item("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "Kids Tee", "t-shirt", ["1-2Y", "7-8Y"]);
    const fact = (product: CatalogItem, size: string) => {
      const refs = createProductRefs();
      return send([], [`{{size:${refFor(refs, product)}:${size}}}`], { refs, products: new Map([[product.id, product]]) }).sent[0];
    };
    expect(fact(toddler, "8")).toContain("7-8Y size available hai");
    expect(fact(toddler, "12Y")).toContain("12Y size mein nahi aata");
    expect(fact(boys, "8")).toContain("7-8 years size team se confirm karna hoga");
  });
});
