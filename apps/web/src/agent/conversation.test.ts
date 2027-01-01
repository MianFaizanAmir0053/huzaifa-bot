import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { bot, chat, hoodie, item, jeans, plainHoodie, reply, said, turn } from "./test-chat";

// Chats as customers have them, after a list of pieces without photos: numbers, photo requests, a size already given,
// and the language of the reply.

const site = "https://huzaifa.pk";
const page = (product: CatalogItem) => `${site}/product/${product.sku.toLowerCase()}`;
const gap = { ...item("88888888-8888-4888-8888-888888888888", "Gap Hoodie", "hoodie", ["Ask us"]), pricePkr: 1800 };
const nike = { ...item("99999999-9999-4999-8999-999999999999", "Nike Hoodie", "hoodie", ["Ask us"]), pricePkr: 3500 };
const shop = [hoodie, gap, nike, plainHoodie, jeans];
const list = (...products: CatalogItem[]) =>
  bot(["Ji, ye dekhein 👇", ...products.map((product, index) => `${index + 1}. *${product.name}*\nQeemat: Rs ${product.pricePkr.toLocaleString("en-US")}\n${page(product)}`), "Link khol kar size chunein aur order karein."].join("\n\n"));
const three = [said("hoodie dikhao"), list(hoodie, gap, nike)];
const rules = (text: string, history = three, catalog = shop) => turn(text, history, undefined, true, catalog, site);
const withAi = (text: string, history: typeof three, answers: Response[], catalog = shop) => turn(text, history, answers, true, catalog, site);

describe("a number after a numbered list", () => {
  it("names a piece of the list", async () => {
    expect((await rules("2")).said).toMatch(/^\*Gap Hoodie\* stock mein hai/);
    expect((await rules("1 aur 3")).said).toBe(`Jo pasand aaye us ka link khol kar apne size mein order kar dein:\n• *BDG Hoodie*: ${page(hoodie)}\n• *Nike Hoodie*: ${page(nike)}`);
    const priced = await rules("no 3 ki price?");
    expect(priced.said).toContain("*Nike Hoodie*\nQeemat: Rs 3,500");
    expect(priced.said).not.toMatch(/BDG|Gap/);
    expect((await rules("2 mein L hai?")).said).toBe(`*Gap Hoodie* stock mein hai, bas L size team se confirm karna hoga.\nYahan se order bhej dein, team aap ka size check kar legi: ${page(gap)}?size=L`);
    // "3 order kar dein" may be how many: the team reads it next to the same numbers.
    expect((await rules("3 L order kar dein")).alert).toMatch(/They were just shown:\n1\. BDG Hoodie .*\n2\. Gap Hoodie .*\n3\. Nike Hoodie .*\nSize L: chest 41-43 in, .*\nMessage: "3 L order kar dein"/);
  });

  it("is told to the model as that piece", async () => {
    const { bodies } = await withAi("2", three, [reply({ messages: ["Ji, ye achi choice hai. Aap ka size kya hai?"] })]);
    expect(bodies[0]).toContain("You: Ji, ye dekhein 👇 [product list: 1. *BDG Hoodie*; 2. *Gap Hoodie*; 3. *Nike Hoodie*]");
    const ref = bodies[0]!.match(/\[(P\d+)\] Gap Hoodie/)![1];
    expect(bodies[0]).toMatch(new RegExp(`SYSTEM NOTE:[^\\n]*\\b${ref}\\b`));
  });

  it("answers our own question when we asked for a number", async () => {
    const age = [...three, bot("Bachay ki age kya hai?")];
    expect((await rules("3", age)).said).not.toMatch(/^\*Nike Hoodie\*/);
  });
});

describe("photos the shop doesn't have yet", () => {
  it("come from the team, for the pieces they mean", async () => {
    const { said: out, alert } = await rules("2 ki pic bhejo");
    expect(out).toBe("Photo abhi mere paas nahi hai, maine team ko bata diya hai. Wo jald isi chat mein bhej denge.");
    expect(alert).toMatch(/Reason: Asks about a photo \(AI unavailable\)\nProduct: Gap Hoodie/);
    for (const text of ["pics bhejo", "yehi dikha do", "real pic hai?", "in ki tasveer?"]) {
      expect((await rules(text)).alert, text).toMatch(/They were just shown:\n1\. BDG Hoodie .*\n2\. Gap Hoodie .*\n3\. Nike Hoodie/);
    }
    // "Again" is about the list.
    expect((await rules("dobara bhejo")).said).toMatch(/^Ji zaroor, ye dobara dekhein 👇\n\n1\. \*BDG Hoodie\*/);
  });

  it("wait until they picked one, when they only look around", async () => {
    const { said: out, alert } = await rules("hoodies ki pics dikhao", []);
    expect(out).toMatch(/^Ji, ye dekhein 👇\n\n1\. \*[^]*In ki photos abhi nahi hain: jo pasand aaye bata dein, team uski photo isi chat mein bhej degi\./);
    expect(alert).toBe("");
    // Then a number is all it takes.
    const next = await rules("2", [said("hoodies ki pics dikhao"), list(hoodie, gap, nike), bot("In ki photos abhi nahi hain: jo pasand aaye bata dein, team uski photo isi chat mein bhej degi.")]);
    expect(next.alert).toMatch(/Asks about a photo[^]*Product: Gap Hoodie/);
  });

  it("are sent when there are some", async () => {
    const pictured = shop.map((product) => ({ ...product, imagePaths: [`products/${product.id}/a.jpg`] }));
    const { said: out, alert } = await rules("2 ki pic bhejo", three, pictured);
    expect(out).toContain("*Gap Hoodie*\nQeemat: Rs 1,800");
    expect(alert).toBe("");
  });

  it("are never promised by the model", async () => {
    const fake = () => reply({ messages: ["Ji, ye rahi photo 👇"], show_products: ["P2"] });
    const team = reply({ messages: ["Photo abhi yahan nahi hai, team isi chat mein bhej degi."], handoff: { requested: true, reason: "Asks for a photo of Gap Hoodie" } });
    const { said: out, bodies, alert } = await withAi("2 ki pic bhejo", three, [fake(), team]);
    expect(bodies[0]).toMatch(/They want to see a picture of P\d+, and there is none here yet/);
    expect(bodies[1]).toContain("that there's no photo here yet and the team will send one in this chat");
    expect(out).toBe("Photo abhi yahan nahi hai, team isi chat mein bhej degi.");
    expect(alert).toMatch(/Reason: Asks for a photo of Gap Hoodie\nProduct: Gap Hoodie/);
  });
});

describe("a size they gave already", () => {
  const asked32 = [said("511 mein 32 hai?"), bot("Ji, *Levi's 511 Black Jeans* mein 32 size available hai.")];

  it("isn't asked again when they order", async () => {
    const hands = reply({ messages: ["Zabardast! Team isi chat mein aap ka order confirm karegi."], handoff: { requested: true, reason: "Wants to order: Levi's 511 Black Jeans, size 32" } });
    // Code hands it over when that is all they say; else the model has to.
    const { said: out, bodies, alert } = await withAi("order karna hai, COD hai?", asked32, [reply({ messages: ["Ji zaroor! Aap ka waist size kya hai?"] }), hands]);
    expect(bodies[0]).toMatch(/They want to order P\d+ and already told you their size for it: 32\. Don't ask for it again/);
    expect(bodies[1]).toMatch(/size: they already told you they want P\d+ in size 32/);
    expect(out).toBe("Zabardast! Team isi chat mein aap ka order confirm karegi.\n\n✅ *Levi's 511 Black Jeans*: 32 size stock mein hai.\n*Order status*: request team ke paas hai ✅ confirm hona baqi ⏳");
    expect(alert).toMatch(/Wants to order: Levi's 511 Black Jeans, size 32\nProduct: Levi's 511 Black Jeans/);
  });

  it("goes to the team also when the model keeps asking, or without it", async () => {
    const again = () => reply({ messages: ["Aap ka size kya hai?"] });
    const stubborn = await withAi("order karna hai, COD hai?", asked32, [again(), again()]);
    expect(stubborn.said).not.toMatch(/size kya hai/);
    expect(stubborn.alert).toMatch(/Wants to order: Levi's 511 Black Jeans, size 32/);
    const { said: out, alert } = await rules("order karna hai", asked32);
    expect(alert).toMatch(/Wants to order: Levi's 511 Black Jeans, size 32\nProduct: Levi's 511 Black Jeans .*\nIn stock: 3 in size 32\n/);
    expect(out).toMatch(/^Aap ki order request mil gayi 👍\n\n\*Levi's 511 Black Jeans\*[^]*\nSize: 32 [^]*\*Order status\*\n/);
  });

  it("comes first when they ask for more", async () => {
    const known = [{ ...plainHoodie, name: "Vans Hoodie", variants: [{ size: "L", normalizedSize: "L", stockQty: 1 }] }, item("77777777-7777-4777-8777-777777777777", "Puma Hoodie", "hoodie", ["S"])];
    const { said: out } = await rules("aur dikhao", [said("hoodie L mein dikhao"), list(hoodie)], [hoodie, gap, ...known]);
    expect(out).toMatch(/^Ji, ye bhi dekhein 👇\n\n1\. \*Vans Hoodie\*/);
    expect(out).not.toContain("Puma");
  });
});

describe("the language of a reply", () => {
  const english = [said("Do you have any hoodies?"), bot("Yes, we do! Which size do you wear?")];
  const urdu = reply({ messages: ["Ji, L size mein ye available hain, team aap se confirm karegi."] });
  const inEnglish = () => reply({ language: "en", messages: ["Sure, our team will check size L for you."] });

  it("is theirs: one in another language is written again", async () => {
    const { said: out, bodies } = await withAi("size M", english, [urdu, inEnglish()]);
    expect(bodies[0]).toContain("REPLY LANGUAGE: English, the language of this chat (their new message doesn't show another).");
    expect(bodies[1]).toContain("language: they write in English and your reply is in Roman Urdu");
    expect(out).toMatch(/^Sure, our team will check size L for you\./);
    expect(out).not.toMatch(/order karein|chunein/);
  });

  it("isn't taken from what the website wrote for them", async () => {
    const button = `Assalam o Alaikum, I have a question about BDG Hoodie, code 11111. ${page(hoodie)}`;
    const { bodies } = await withAi(button, [], [reply({ messages: ["Walaikum assalam! Ji bataein, kya poochna hai?"] })]);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain("REPLY LANGUAGE: English, as their message doesn't show their language yet.");
    // Their own words after it count.
    const { bodies: own } = await withAi(`${button} ye L mein hai?`, [], [reply({ messages: ["Ji, *BDG Hoodie* mein L hai."] })]);
    expect(own[0]).toContain("REPLY LANGUAGE: Roman Urdu (Urdu in Latin letters), like their message.");
  });

  it("changes when they ask for another", async () => {
    const { bodies } = await withAi("please speak English", three, [inEnglish()]);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain("REPLY LANGUAGE: the one they ask for in their new message.");
  });
});

describe("a question about the shop", () => {
  it("doesn't bring the pieces again, and tells the team what they were looking at", async () => {
    const { said: out, alert } = await rules("delivery kitne ki hai? COD hai?");
    expect(out).toBe("Ye detail mere paas nahi hai, is liye team ko bata diya hai. Wo jald isi chat mein confirm kar denge.");
    expect(alert).toMatch(/Asks about delivery and payment[^\n]*\nThey were just shown:\n1\. BDG Hoodie .*\n2\. Gap Hoodie .*\n3\. Nike Hoodie/);
  });
});

describe("shopping for a child", () => {
  const kid = (n: number, name: string, category: string, sizes: string[]) => ({ ...item(`${String(n).repeat(8)}-0000-4000-8000-000000000000`, name, category, sizes), sku: `KID${n}` });
  const jacket = kid(1, "Starz Kids Jacket", "jacket", ["Ask us"]);
  const leather = kid(2, "Boys Leather Jacket", "jacket", ["Ask us"]);
  const teds = kid(3, "Ted Baker Jeans", "jeans", ["8Y", "10Y"]);
  const small = kid(4, "Crush T Shirt", "t-shirt", ["4-5Y", "5-6Y"]);
  const sweater = kid(5, "Boys Sweater", "sweater", ["Ask us"]);
  const kidsHoodie = kid(6, "Boys Hoodie", "hoodie", ["Ask us"]);
  const kids = [jacket, leather, teds, small, sweater, kidsHoodie];
  const store = [...kids, ...shop, item("77777777-0000-4000-8000-000000000000", "Zara Jacket", "jacket", ["Ask us"])];
  const talk = async (...messages: string[]) => (await chat(messages, store, site)).map((answer) => ({ said: answer.said, alert: answer.alert }));
  const adults = /BDG|Gap|Nike|Zara|Levi/;

  it("goes from the list to the age, more pieces and the order", async () => {
    const [list, picked, aged, more, order] = await talk("bachon ki jacket hai?", "2", "8", "aur dikhao", "starz wali order kar dein");
    expect(list!.said).toMatch(/1\. \*Boys Leather Jacket\*[^]*2\. \*Starz Kids Jacket\*[^]*Bachay ki age yahan bata dein/);
    expect(picked!.said).toBe(`*Starz Kids Jacket* stock mein hai, size team se confirm karna hoga.\nBachay ki age bata dein, ya yahan size chun kar bhej dein, team check kar legi: ${page(jacket)}`);
    // The piece and the age are all it takes: the team has it, and they know.
    expect(aged!.said).toMatch(/^Aap ki order request mil gayi 👍\n\n\*Starz Kids Jacket\* \(KID1\)\nSize: 7-8 years\n[^]*\*Order status\*\n✅ Request team ko mil gayi\n⏳ Ab team 7-8 years size check karegi\n/);
    expect(aged!.alert).toContain("Wants to order: Starz Kids Jacket, size 7-8 years (check the size)");
    expect(more!.said).toMatch(/^Ji, ye bhi dekhein 👇[^]*?\*Ted Baker Jeans\*[^]*8Y size order karein/);
    expect(order!.alert).toMatch(/Starz Kids Jacket, size 7-8 years \(check the size\)\nProduct: Starz Kids Jacket \(KID1\)[^\n]*\nIn stock: 3\nSizes: not recorded/);
    for (const { said: out } of [list, picked, aged, more] as { said: string }[]) expect(out).not.toMatch(adults);
  });

  it("answers an age with every piece of the list that may come in it", async () => {
    const [, aged] = await talk("kids jackets", "8 saal");
    expect(aged!.said).toBe(`Jo pasand aaye us ka link khol kar apne size mein order kar dein:\n• *Boys Leather Jacket*: ${page(leather)}?size=7-8-years\n• *Starz Kids Jacket*: ${page(jacket)}?size=7-8-years\nConfirm karne se pehle team aap ka size check kar legi.`);
  });

  it("says when nothing of the kind comes in that age, and shows what else does", async () => {
    const [, aged] = await talk("kids t shirt", "8 saal");
    expect(aged!.said).toMatch(/^Sorry, 8 saal ke liye kids t-shirt abhi nahi hai\. Bachon ke liye ye dekhein 👇[^]*\*Ted Baker Jeans\*/);
    expect(aged!.said).not.toMatch(/Crush/);
    expect(aged!.said).not.toMatch(adults);
    const { bodies } = await withAi("8 saal", [said("kids t shirt"), bot(`Here's what we have 👇\n\n*Crush T Shirt*\nPrice: Rs 2,500\nSizes: 4-5Y, 5-6Y\nPick your size and order: ${page(small)}`)], [reply({ messages: ["Sorry, 8 saal mein t-shirt abhi nahi hai."] })], store);
    expect(bodies[0]).toContain("They want it for a child of 8, and no kids' t-shirt the shop has comes in that age: say so in a few words.");
  });

  it("keeps to the kind they were looking at when they add who it's for", async () => {
    const [, forKids, , forThemselves] = await talk("jacket hai?", "bachon ke liye?", "hoodie bhi hai?", "mere liye bhi hoodie dikhao");
    expect(forKids!.said).toMatch(/\*(?:Starz Kids|Boys Leather) Jacket\*/);
    expect(forKids!.said).not.toMatch(/T Shirt\*|Zara/);
    expect(forThemselves!.said).toMatch(/1\. \*(?:BDG|Gap|Nike|Zara) Hoodie\*/);
  });

  it("shows the child's pieces first when they go on to another kind", async () => {
    const [, hoodies] = await talk("bachon ki jacket", "hoodie bhi hai?");
    expect(hoodies!.said).toMatch(/1\. \*Boys Hoodie\*[^]*2\. \*(?:BDG|Gap|Nike|Zara) Hoodie\*/);
    expect(hoodies!.said).toMatch(/Kaunsa pasand aya\? Size ya bachay ki age bhi bata dein\.$/);
  });
});

describe("what the model leaves to the team though it's here", () => {
  const photo = { ...gap, imagePaths: [`products/${gap.id}/a.jpg`] };
  const shown = [said("gap hoodie"), bot(`Ji 👇\n\n*Gap Hoodie*\nQeemat: Rs 1,800\nSizes: apna size batayein, hum check karenge\nSize chunein aur order karein: ${page(gap)}`)];
  const handsOver = (text: string, reason: string) => reply({ messages: [text], handoff: { requested: true, reason } });

  it("a picture that is on the card: written again, then sent by the rules", async () => {
    const promise = () => handsOver("Team aap ko iski real photo bhej degi.", "Asks for a photo of Gap Hoodie");
    const { bodies, sent, alert } = await withAi("iski pic bhejo", shown, [promise(), promise()], [photo, jeans]);
    expect(bodies[1]).toContain("photo:");
    expect(sent.find((message) => message.contentType === "image")?.mediaPath).toBe(photo.imagePaths[0]);
    expect(alert).toBe("");
  });

  it("a price that is recorded", async () => {
    const { bodies } = await withAi("price?", shown, [reply({ messages: ["Qeemat team confirm karegi."] }), reply({ messages: ["Ye rahi qeemat 👇"], show_products: ["P1"] })], [gap, jeans]);
    expect(bodies[1]).toContain("price:");
  });
});
