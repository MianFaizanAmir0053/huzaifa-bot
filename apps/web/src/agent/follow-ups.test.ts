import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { DEFAULT_SHOP_SETTINGS } from "../shop/settings";
import { answerPieceTopics, followUpIn, pieceTopicsIn, promisesPhoto, saysOn, withholdsPrice } from "./follow-ups";
import { ASK, bot, card, CHART, hoodie, item, jeans, L_MEASURES, order, plainHoodie, reply, said, turn } from "./test-chat";

describe("what a message asks about the pieces just shown", () => {
  it.each([
    ["price?", "price"], ["kitne ki hai?", "price"], ["ye kitne ka hai", "price"], ["how much?", "price"], ["doosri wali ki qeemat", "price"],
    ["sizes?", "sizes"], ["konse size hain", "sizes"], ["which sizes do you have?", "sizes"], ["koi aur size hai?", "sizes"],
    ["ye mujhe fit aayega?", "fit"], ["what size should I take", "fit"], ["size chart bhejo", "chart"],
    ["aur dikhao", "more"], ["koi aur", "more"], ["is jaisi aur dikhao", "more"], ["any other design?", "more"],
    ["sasti wali dikhao", "cheaper"], ["bohat mehngi hai", "cheaper"], ["aur colours?", "colours"], ["is mein aur colour hai?", "colours"],
    ["ye available hai?", "this"], ["mujhe ye chahiye", "this"], ["acha hai", "this"], ["iska link bhejo", "this"],
    ["nahi chahiye", "no"], ["ye pasand nahi", "no"], ["I don't want this", "no"],
    // About the shop, not the pieces, unless the price comes along.
    ["delivery kitne ki hai? COD hai?", undefined], ["delivery charges kitne hain", undefined], ["delivery kitne ki hai aur COD hai?", undefined], ["COD available hai?", undefined],
    ["price aur delivery?", "price"], ["kitne ki hai aur delivery kab tak?", "price"], ["delivery ke sath kitne ki?", "price"], ["COD hai? aur dikhao", "more"],
    ["acha", undefined], ["ok", undefined], ["shukriya, ye acha tha", undefined], ["website ka link do", undefined], ["Ali Raza, house 12 street 4", undefined],
  ])("%j: %s", (text, kind) => {
    expect(followUpIn(text)).toBe(kind);
  });

  it.each([
    ["fabric kaisa hai?", false, ["fabric"]], ["ye garam hai?", true, ["fabric"]], ["garam kapray dikhao", false, []], ["achay fabric ki shirt dikhao", false, []],
    ["original hai ya first copy?", false, ["original"]], ["original levis dikhao", false, []], ["last price?", false, ["discount"]], ["kuch kam kar dein", false, ["discount"]],
    ["3000 se kam", false, []], ["original pic bhejo", true, ["photos"]], ["length kitni hai?", false, ["measurements"]], ["kya ye men ke liye hai?", true, ["wearer"]], ["ladies hoodie hai?", false, []],
    ["shop ke liye 50 hoodies chahiye wholesale mein", false, ["bulk"]], ["20 pcs mil jayenge?", false, ["bulk"]], ["2 piece suit hai?", false, []], ["32 size hai?", true, []],
  ] as const)("only the team can answer %j (about a piece: %s): %j", (text, pointed, topics) => {
    expect(pieceTopicsIn(text, pointed)).toEqual(topics);
  });

  it("answers from what the shop wrote down, and leaves the rest to the team", () => {
    const shop = { ...DEFAULT_SHOP_SETTINGS, about: "Imported leftovers. All our jeans are 100% original.", otherFaq: "" };
    const cotton = { ...hoodie, material: "Cotton fleece" };
    expect(answerPieceTopics(["original", "fabric", "discount"], shop, [cotton], ({ name }) => name)).toEqual({ known: ["All our jeans are 100% original.", "BDG Hoodie: Cotton fleece"], unknown: ["discount"] });
    expect(answerPieceTopics(["fabric"], shop, [hoodie], ({ name }) => name)).toEqual({ known: [], unknown: ["fabric"] });
  });
});

describe("what a reply leaves to the team though the shop has it", () => {
  it.each([
    ["Team aap ko real photo bhej degi.", true], ["Our team will share pictures in this chat", true], ["ٹیم تصویر بھیج دے گی", true],
    ["Ye rahi photo, size team confirm karegi", false], ["Ye rahi iski photo aur team size check kar legi", false], ["Here's the photo 👇 Our team will confirm the size.", false],
  ])("a picture: %j (%s)", (text, promised) => {
    expect(promisesPhoto(text)).toBe(promised);
  });

  it.each([
    ["Qeemat team batayegi", true], ["Price abhi confirm nahi hai", true], ["I don't have the price", true], ["قیمت ٹیم بتائے گی", true],
    ["Qeemat Rs 2,500 hai", false], ["Delivery price team batayegi", false], ["Last price team batayegi", false], ["Is se kam price nahi hai", false], ["Size team confirm karegi, qeemat card par hai", false],
  ])("a price: %j (%s)", (text, withheld) => {
    expect(withholdsPrice(text)).toBe(withheld);
  });
});

describe("what a reply says on a topic only the team knows", () => {
  it.each([
    ["Iska fabric bohat acha aur comfortable hai, winter ke liye best hai. Main team se confirm karta hoon.", ["fabric"], undefined, "said"],
    ["Fabric soft hai lekin team confirm kar degi.", ["fabric"], undefined, "said"],
    ["Fabric ka team check kar ke batayegi. Aap ka size kya hai?", ["fabric"], undefined, "left"],
    ["Ye garam hai ya nahi, team bata degi.", ["fabric"], undefined, "left"],
    ["Ji ye 100% original hai!", ["original"], undefined, "said"],
    ["Is price mein discount nahi hai.", ["discount"], undefined, "said"], ["Hamari prices fix hoti hain, team bata degi.", ["discount"], undefined, "said"],
    ["Team aap ko jald jawab degi.", ["discount"], undefined, undefined],
    ["Ji black mein available hai, team size check karegi.", [], "black", "said"],
    ["Team check kar legi ke is mein black colour hai.", [], "black", "left"],
    ["Our team will check the colour and tell you.", [], "black", "left"],
    ["Ji bilkul, ye dekhein 👇", [], "black", undefined],
    ["Ye rahi hoodies 👇 Black ka team check kar ke batayegi.", [], "black", "left"],
    ["Ye dekhein 👇 Brown, green ya black ka team check kar legi.", [], "brown, green or black", "left"],
    ["Ye green mein available hai.", [], "brown, green or black", "said"],
  ] as const)("%j", (text, topics, colour, verdict) => {
    expect(saysOn(text, topics, colour)).toBe(verdict);
  });
});

describe("follow-ups in the chat", () => {
  const site = "https://huzaifa.pk";
  const page = (product: CatalogItem) => `${site}/product/${product.sku.toLowerCase()}`;
  const priced = (product: CatalogItem, pricePkr: number) => ({ ...product, pricePkr });
  const gap = priced(item("88888888-8888-4888-8888-888888888888", "Gap Hoodie", "hoodie", ["Ask us"]), 1800);
  const nike = priced(item("99999999-9999-4999-8999-999999999999", "Nike Hoodie", "hoodie", ["Ask us"]), 3500);
  const shop = [hoodie, plainHoodie, gap, nike, jeans];
  const one = [said("bdg hoodie hai?"), card(hoodie)];
  const two = [said("hoodie dikhao"), card(plainHoodie), card(hoodie)];
  const rules = (text: string, history = one, catalog = shop, quoted?: string[]) => turn(text, history, undefined, true, catalog, site, quoted);
  const withAi = (text: string, history: typeof one, answers: Response[], quoted?: string[]) => turn(text, history, answers, true, shop, site, quoted);

  describe("without the AI", () => {
    it("answers about the one piece and leads to its page", async () => {
      for (const text of ["sizes?", "available hai?", "mujhe ye chahiye", "bohat pyari hai", "iska link bhejo"]) {
        expect((await rules(text)).said, text).toBe(`*BDG Hoodie* mein S, M, L aur XL size available hain.\nYahan apna size chun kar order kar dein: ${page(hoodie)}`);
      }
      // No sizes recorded: they send theirs from the page.
      expect((await rules("konse size hain?", [said("zara hoodie hai?"), card(plainHoodie)])).said).toBe(`*Zara Hoodie* stock mein hai, size team se confirm karna hoga.\nYahan se apna size bhej dein, team check kar legi: ${page(plainHoodie)}`);
      expect((await rules("price?")).said).toMatch(/^Ji, qeemat ye hai 👇\n\n\*BDG Hoodie\*\nQeemat: Rs 2,500/);
      expect((await rules("ye mujhe fit aayega?")).said).toBe(`${ASK}\n\n${CHART}\nSize chunein aur order karein: ${page(hoodie)}`);
      expect((await rules("nahi chahiye")).said).toBe("Koi baat nahi 😊 Kuch aur dikhaun?");
      expect((await rules("acha")).said).toBe("Ji 😊 Aur kuch dekhna ho to bata dein.");
    });

    it("picks the one they mean out of several", async () => {
      expect((await rules("doosri wali mein konse size hain?", two)).said).toMatch(/^\*BDG Hoodie\* mein S, M, L aur XL/);
      const priceOf = (await rules("zara wali ki price?", two)).said;
      expect(priceOf).toContain("*Zara Hoodie*");
      expect(priceOf).not.toContain("BDG");
      expect((await rules("ye available hai?", two, shop, [two[2]!.text!])).said).toMatch(/^\*BDG Hoodie\* mein/);
      // Every one of them for the team, when they don't say which.
      expect((await rules("last price?", two)).alert).toMatch(/They were just shown:\n1\. Zara Hoodie .*\n2\. BDG Hoodie/);
      expect((await rules("sab available hain?", two)).said).toContain(`• *Zara Hoodie*: ${page(plainHoodie)}\n• *BDG Hoodie*: ${page(hoodie)}`);
    });

    it("shows more of the same, never the same again", async () => {
      const more = await rules("aur dikhao", two);
      expect(more.said).toMatch(/^Ji, ye bhi dekhein 👇\n\n1\. \*Gap Hoodie\*\nQeemat: Rs 1,800\n\S+\n\n2\. \*Nike Hoodie\*\n/);
      expect(more.said).not.toMatch(/BDG|Zara|Levi/);
      for (const text of ["koi aur design", "new design dikhao"]) expect((await rules(text, two)).said, text).toMatch(/^Ji, ye bhi dekhein/);
      // A brand on its own after hoodies: its hoodies.
      const denim = { ...jeans, id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", sku: "NKJ01", name: "Nike Jeans" };
      const brand = await rules("nike ki dikhao", two, [denim, ...shop]);
      expect(brand.said).toContain("*Nike Hoodie*");
      expect(brand.said).not.toContain("*Nike Jeans*");
      const cheaper = await rules("sasti wali dikhao", two);
      expect(cheaper.said).toContain("*Gap Hoodie*");
      expect(cheaper.said).not.toContain("Nike");
      const all = [...two, said("aur dikhao"), card(gap), card(nike)];
      expect((await rules("aur dikhao", all)).said).toBe(`Is tarah ki abhi itni hi hain.\nBaaki sab yahan dekh lein: ${site}/`);
    });

    it("sends the shop's size chart, with or without a piece", async () => {
      for (const [text, history] of [["size chart bhejo", one], ["hoodie ka size chart?", []]] as const) {
        expect((await rules(text, [...history])).said, text).toBe(`Shirts, t-shirts, hoodies and jackets (body measurements)\n${CHART.slice(CHART.indexOf("`"), CHART.lastIndexOf("`") + 1)}\nSab inches mein.\n${ASK}`);
      }
    });

    it("leaves to the team what nobody wrote down, and says nothing about it itself", async () => {
      for (const [text, about] of [["original hai?", "whether it's original"], ["last price?", "a lower price or discount"], ["ye garam hai?", "the fabric or quality"], ["black mein hai?", "whether it comes in black"], ["aur colours?", "its colours"]] as const) {
        const { said: out, alert } = await rules(text);
        expect(out, text).toBe("Ye team hi sahi bata sakti hai, maine unhein bata diya hai. Wo jald isi chat mein jawab denge.");
        expect(alert, text).toContain(`Asks about ${about}`);
        expect(alert, text).toContain("Product: BDG Hoodie");
      }
      // Named with the question: the piece as well.
      const named = await rules("bdg hoodie original hai?", []);
      expect(named.said).toMatch(/\*BDG Hoodie\*[^]*Ye team hi sahi bata sakti hai/);
      expect(named.alert).toContain("BDG Hoodie");
    });

    it("answers the price also when the message asks about the shop", async () => {
      for (const text of ["price kya hai aur kab tak milega?", "iski price aur delivery charges bta dein", "price kya hai or delivery kitne din mein?", "how much and when can I get it?"]) {
        const { said: out, alert } = await rules(text);
        expect(out, text).toMatch(/^(?:Ji, qeemat ye hai|Here's the price) 👇\n\n\*BDG Hoodie\*\n(?:Qeemat|Price): Rs 2,500[^]*(?:team ko bata diya hai|asked our team)/);
        expect(alert, text).toContain("Reason: Asks about delivery (not filled in under Shop info)\nProduct: BDG Hoodie");
      }
      expect((await rules("ye kitne ki hai aur cod hai?")).alert).toContain("Reason: Asks about payment (not filled in under Shop info)");
      expect((await rules("price aur size?")).said).toMatch(/^Ji, qeemat ye hai 👇\n\n\*BDG Hoodie\*\nQeemat: Rs 2,500\nSizes: S, M, L, XL/);
    });

    it("names who a search was for when there is none", async () => {
      const ladies = item("77777777-7777-4777-8777-777777777777", "Ladies Cardigan Sweater", "sweater", ["Ask us"]);
      expect((await rules("ladies hoodie hai?", [], [...shop, ladies])).said).toMatch(/^Sorry, ladies hoodie abhi available nahi hai\. Ye milti julti hain 👇\n\n\*Ladies Cardigan Sweater\*/);
    });

    it("leaves bulk orders to the team, with the pieces they ask for", async () => {
      const bulk = await rules("mujhe shop ke liye 50 hoodies chahiye wholesale mein", []);
      expect(bulk.said).toMatch(/^Ji, ye dekhein[^]*\*BDG Hoodie\*[^]*Ye team hi sahi bata sakti hai/);
      expect(bulk.alert).toContain("Reason: Asks about a bulk or wholesale order (AI unavailable)");
      expect((await rules("bulk order ka kya rate hai?")).alert).toContain("a bulk or wholesale order (AI unavailable)\nProduct: BDG Hoodie");
    });

    it("never says a colour isn't there when nobody recorded the colours", async () => {
      const { said: out, alert } = await rules("black hoodie hai?", []);
      expect(out).toContain("Hoodie*");
      expect(out).toContain("team black check kar ke batayegi");
      expect(out).not.toMatch(/nahi hai\b/);
      expect(alert).toBe("");
      // One that is recorded in it comes alone, without a question about colours.
      const known = await rules("black hoodie hai?", [], [...shop, { ...item("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Puma Hoodie", "hoodie", ["M"]), color: "Black" }]);
      expect(known.said).toContain("*Puma Hoodie (Black)*");
      expect(known.said).not.toMatch(/\*BDG|check kar ke/);
      // The order still says which colour to look for.
      const ordered = await rules("bdg wali L order kar dein", [said("black hoodie hai?"), ...two.slice(1)]);
      expect(ordered.alert).toMatch(/Product: BDG Hoodie[^]*Colour asked for: black \(not recorded, please check\)/);
    });
  });

  describe("with the AI", () => {
    const team = (about: string) => reply({ messages: ["Team check kar ke isi chat mein batayegi."], handoff: { requested: true, reason: `Asks about ${about}: BDG Hoodie` } });

    it("doesn't let it guess what only the team knows", async () => {
      const guess = () => reply({ messages: ["Iska fabric bohat soft aur garam hai."] });
      const fixed = await withAi("fabric kaisa hai?", one, [guess(), team("the fabric")]);
      expect(fixed.bodies[1]).toContain("they ask about the fabric or quality, which nothing in the data says");
      expect([fixed.said, fixed.alert.includes("Asks about the fabric: BDG Hoodie")]).toEqual(["Team check kar ke isi chat mein batayegi.", true]);
      // Handing it over doesn't make a guess right.
      const both = await withAi("fabric kaisa hai?", one, [reply({ messages: ["Fabric bohat soft hai. Team confirm karegi."], handoff: { requested: true, reason: "Asks about the fabric: BDG Hoodie" } }), team("the fabric")]);
      expect([both.said, both.bodies.length]).toEqual(["Team check kar ke isi chat mein batayegi.", 2]);
      const stubborn = await withAi("fabric kaisa hai?", one, [guess(), guess()]);
      expect(stubborn.said).not.toContain("soft");
      expect(stubborn.said).toContain("Ye team hi sahi bata sakti hai");
      expect(stubborn.alert).toContain("Product: BDG Hoodie");
    });

    it("answers neither yes nor no about a colour nobody recorded", async () => {
      const yes = () => reply({ messages: ["Ji bilkul, ye dekhein 👇"], show_products: ["P1"] });
      const checked = reply({ messages: ["Ye dekhein 👇", "Black ka team check kar ke batayegi, kaunsi pasand aayi?"], show_products: ["P1"] });
      const { said: out, bodies } = await withAi("black hoodie hai?", [], [yes(), checked]);
      expect(bodies[0]).toContain("no piece here is recorded in it and some have no colour recorded");
      expect(bodies[1]).toContain("they ask for black, which isn't recorded for these pieces");
      expect(out).toContain("Black ka team check kar ke batayegi");
      expect((await withAi("black hoodie hai?", [], [yes(), yes()])).said).toMatch(/team black check kar ke batayegi/);
    });

    it("keeps to the piece of the card they replied to", async () => {
      const wrong = reply({ messages: ["*Zara Hoodie* stock mein hai."] });
      const { bodies, said: out } = await withAi("ye available hai?", two, [wrong, reply({ messages: ["Ji, *BDG Hoodie* available hai."] })], [two[2]!.text!]);
      expect(bodies[1]).toContain("their message is about P1 (BDG Hoodie): answer about that one");
      expect(out).toBe(`Ji, *BDG Hoodie* available hai.\nSize chunein aur order karein: ${page(hoodie)}`);
    });

    it("gives the page of a piece they want, but not reply after reply", async () => {
      const ask = () => reply({ messages: ["Kaunsa size chahiye?"] });
      const wanted = await withAi("mujhe ye chahiye", one, [ask()]);
      expect(wanted.said).toBe(`Kaunsa size chahiye?\n\n${CHART}\nSize chunein aur order karein: ${page(hoodie)}`);
      expect((await withAi("ye lena hai", [...one, said("mujhe ye chahiye"), bot(wanted.said)], [ask()])).said).toBe("Kaunsa size chahiye?");
      expect((await withAi("mujhe ye chahiye", two, [reply({ messages: ["Kaunsi wali?"] })])).said).toBe("Kaunsi wali?");
    });

    it("sends the card with the price even when the model forgets it", async () => {
      const forgot = () => reply({ messages: ["Price card par hai, delivery ka team bata degi."], handoff: { requested: true, reason: "Asks about delivery" } });
      expect((await withAi("price kya hai aur kab tak milega?", one, [forgot()])).said).toMatch(/^Price card par hai[^]*\*BDG Hoodie\*\nQeemat: Rs 2,500/);
      // "Last price?" is about less than that.
      expect((await withAi("last price?", one, [team("a lower price or discount")])).said).not.toContain("Qeemat");
    });

    it("never offers ladies a men's piece", async () => {
      const ladies = item("77777777-7777-4777-8777-777777777777", "Ladies Cardigan Sweater", "sweater", ["Ask us"]);
      const catalog = [ladies, ...shop];
      const show = (name: string, messages: string[]) => (body: string) => reply({ messages, show_products: [new RegExp(`\\[(P\\d+)\\] ${name}`).exec(body)?.[1] ?? "P1"] });
      const ask = async (first: ReturnType<typeof show>, second: ReturnType<typeof show>) => {
        // The refs the model sees depend on the search, so they are read from what it got.
        const { bodies } = await turn("ladies hoodie hai?", [], [reply({ messages: ["Ji."] }), reply({ messages: ["Ji."] })], true, catalog, site);
        return turn("ladies hoodie hai?", [], [first(bodies[0]!), second(bodies[0]!)], true, catalog, site);
      };
      const none = "Ladies hoodie abhi nahi hai, ye dekhein 👇";
      const fixed = await ask(show("BDG Hoodie", ["Ji bilkul, ye dekhein 👇"]), show("Ladies Cardigan Sweater", [none]));
      expect(fixed.bodies[0]).toContain("They want a hoodie for ladies, and the shop has none right now: say so");
      expect(fixed.bodies[1]).toContain("who: they want a piece for ladies, and P");
      expect(fixed.said).toMatch(/^Ladies hoodie abhi nahi hai[^]*\*Ladies Cardigan Sweater\*/);
      const stubborn = await ask(show("BDG Hoodie", ["Ji bilkul 👇"]), show("BDG Hoodie", ["Ji bilkul 👇"]));
      expect(stubborn.said).toMatch(/^Sorry, ladies hoodie abhi available nahi hai\. Ye milti julti hain 👇\n\n\*Ladies Cardigan Sweater\*/);
      expect(stubborn.said).not.toContain("*BDG Hoodie*");
    });

    it("tells them the team knows of their order, once", async () => {
      const unsaid = reply({ messages: ["{{size:P1:L}}, team se confirm karna hoga."], handoff: { requested: true, reason: "Wants to order: Zara Hoodie, size L" } });
      const { said: out, alert } = await withAi("pehli wali pasand hai, L", two, [unsaid]);
      expect(out).toMatch(/^\*Zara Hoodie\* stock mein hai, bas L size team se confirm karna hoga\.\nJi zaroor — maine team ko bata diya hai, wo jald isi chat mein aap se order confirm kar lenge\.\n\nSize L: chest [^\n]*\nRecommended: apna exact chest [^\n]*\n\*Order status\*: [^\n]*$/);
      expect(alert).toContain(`Product: Zara Hoodie (44444), Rs 2,500\nSize: L (${L_MEASURES})\nIn stock: 3\n`);
    });

    it("sends the size chart before its answer", async () => {
      const { said: out, bodies } = await withAi("size chart bhejo", one, [reply({ messages: ["Aapka chest kitne inch hai?"] })]);
      expect(out).toMatch(/^Shirts, t-shirts[^]*\nSab inches mein\.\nAapka chest kitne inch hai\?$/);
      expect(out.match(/```Size/g)).toHaveLength(1);
      expect(bodies[0]).toContain("The shop's size chart goes out right before your message");
    });

    it("tells the team the very piece its reason names, whatever the order of the words", async () => {
      const plain = item("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "Levi's 511 Jeans", "jeans", ["Ask us"]);
      const smoke = { ...item("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "Levi's 511 (Smoke Grey) Jeans", "jeans", ["Ask us"]), color: "Smoke Grey" };
      const second = (answers: Response[]) => turn("doosri wali 32 order kar dein, COD hai?", [said("levis 511 jeans dikhao"), card(plain), card(smoke)], answers, true, [plain, smoke], site);
      const right = `Product: Levi's 511 (Smoke Grey) Jeans (${smoke.sku})`;
      expect((await second([order("Levi's 511 Jeans (Smoke Grey), size 32")])).alert).toContain(right);
      // The first one, where they said the second: asked again, and never sent like that.
      const { alert, bodies } = await second([order("Levi's 511 Jeans, size 32"), order("Levi's 511 Jeans, size 32")]);
      expect(bodies[1]).toMatch(/their message is about P\d \(Levi's 511 \(Smoke Grey\) Jeans\)/);
      expect(alert).toContain(right);
      expect(alert).toContain("Size: 32");
      // Names, not the labels of the model's data.
      for (const written of ["Levi's 511 (Smoke Grey) Jeans (P2), size 32", "P2, size 32"]) {
        expect((await second([order(written)])).alert, written).toMatch(/Wants to order: Levi's 511 (?:\(Smoke Grey\) )?Jeans, size 32\n/);
      }
      const sizes = await withAi("doosri wali mein konse size hain?", two, [reply({ messages: ["{{sizes:P1}}."] }), reply({ messages: ["{{sizes:P2}}."] })]);
      expect(sizes.bodies[0]).toMatch(/they mean P2: answer about that one\.[^]*\[P2\] BDG Hoodie/);
      expect(sizes.said).toMatch(/^\*BDG Hoodie\* mein S, M, L aur XL/);
    });
  });
});
