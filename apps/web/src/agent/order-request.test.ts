import { describe, expect, it } from "vitest";
import { chat, hoodie, item, PICTURE, plainHoodie, reply, type Said } from "./test-chat";

// The team takes the orders. Once a customer has said which piece and which size, the team has it at once and the
// customer hears how far it is, as often as they ask: never the same question, link or button again (order-request.ts).

const SITE = "https://shop.example";
const NOW = "2026-09-28T15:59:30Z";
const ask = ["Ask us"];
const piece = (n: number, sku: string, name: string, category: string, sizes = ask) => ({ ...item(`${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`, name, category, sizes), sku });
const trouser = piece(1, "TRS01", "Comet Kids Trouser", "trouser");
const sweater = piece(2, "SWT01", "Boys Sweater", "sweater");
const tee = piece(3, "TEE01", "Kids Rocket T Shirt", "t-shirt", ["5-6Y", "8Y", "10-12Y"]);
const jacket = piece(4, "JKT01", "Kids Winter Jacket", "jacket");
const shop = [trouser, sweater, tee, jacket, hoodie, plainHoodie];

const voice = (text: string, ...answers: Response[]): Said => ({ text, spoken: true, ...(answers.length ? { answers } : {}) });
const talk = (messages: readonly Said[], catalog = shop) => chat(messages, catalog, SITE, { teamStays: true, tillAt: NOW });
const words = (text: string) => text.toLowerCase();

const BUTTON = /\bbutton (?:dabayein|daba dein|par click|aa jata)/i;
const ASKS_SIZE = /kaunsa size|size bata(?:yein| dein)|(?:age|umar) bata(?:yein| dein)|size chun/i;

describe("a piece and its size", () => {
  const upTo = (ai: boolean): Said[] => [
    voice("salam, do bachon ke kapre chahiye, ek dedh saal ka hai aur ek paanch chhe saal ka", ...(ai ? [reply({ messages: ["Ji, ye dekhein 👇"], show_products: ["P1", "P2"] })] : [])),
    ai ? { text: "Comet kids trouser", answers: [reply({ messages: ["Ji, ye dekhein 👇", "Kis age ke liye chahiye?"], show_products: ["P1"] })] } : "Comet kids trouser",
  ];

  it.each([["by the rules", false], ["with the model", true]] as const)("are an order request the moment both are known: %s", async (_how, ai) => {
    const [, named, sized] = await talk([...upTo(ai), "1_2 years"]);
    expect(named!.said).toContain("*Comet Kids Trouser*");
    expect(sized!.bodies).toEqual([]);
    expect(sized!.said).toMatch(
      /^Aap ki order request mil gayi 👍\n\n\*Comet Kids Trouser\* \(TRS01\)\nSize: 1-2 years\nQeemat: Rs 2,500\n✅ Ye piece stock mein hai \(abhi check kiya hai\)\n\n\*Order status\*\n✅ Request team ko mil gayi\n⏳ Ab team 1-2 years size check karegi\n▫️ Phir isi chat mein order confirm karegi\n/,
    );
    expect(sized!.alert).toMatch(/^New order request from the chat\n/);
    expect(sized!.alert).toContain("Reason: Wants to order: Comet Kids Trouser, size 1-2 years (check the size)\n");
    expect(sized!.alert).toContain("They shop for children of 2 and 6 years");
  });

  it("stay with the team's request whatever they write next: its state each time, and never the same line twice", async () => {
    const nonsense = () => [reply({ messages: ["Age select karke 'Place Order' button dabayein."] }), reply({ messages: ["Page par order ka button daba dein."] })];
    const replies = await talk([
      ...upTo(false),
      "1_2 years",
      voice("bhai bar bar size hi pooch rahe ho, bata to diya hai, order kar dein"),
      voice("order kaise karun main?", ...nonsense()),
      { ...PICTURE, text: "", answers: nonsense() },
      voice("is mein button kahan hai order ka, mujhe nazar nahi aa raha", ...nonsense()),
      "mera order kahan tak pohncha?",
    ]);
    const after = replies.slice(3);
    for (const [index, { said, alert }] of after.entries()) {
      expect(said).not.toMatch(BUTTON);
      expect(said).not.toMatch(ASKS_SIZE);
      expect(said).not.toContain(`${SITE}/product/trs01`);
      // A picture nothing was recognised in goes to the team, and that is what they hear.
      if (index !== 2) expect(words(said)).toMatch(/request (?:isi chat se )?team (?:ko|ke paas)/);
      // The team has it already.
      expect(alert).not.toContain("New order request");
    }
    expect(after[0]!.said).toMatch(/^Maazrat/);
    const openings = after.map(({ said }) => said.split("\n")[0]);
    expect(new Set(openings).size).toBe(openings.length);
  });

  it("never pick one of two pieces with the same name for them: the team hears of both", async () => {
    const both = [piece(5, "NOVA1", "Nova Hoodie", "hoodie", ["M", "L"]), { ...piece(6, "NOVA2", "Nova Hoodie", "hoodie", ["M", "L"]), pricePkr: 3100 }];
    const [, answer] = await talk(["nova hoodie hai?", "L order kar dein"], [...both, hoodie]);
    expect(answer!.alert).toMatch(/NOVA1[^]*NOVA2/);
    expect(answer!.said).not.toMatch(/NOVA\d|Qeemat/);
  });
});

describe("what comes after the request", () => {
  const ordered = ["bdg hoodie hai?", "L"] as const;
  const after = async (...messages: Said[]) => (await talk([...ordered, ...messages])).slice(2);

  it("reaches the team: another piece, another size, more of it, their chest, a change or a no", async () => {
    const [second] = await after("comet kids trouser bhi 1-2 years mein order karna hai");
    expect(second!.alert).toMatch(/^One more piece for their order request\n/);
    expect(second!.alert).toMatch(/Reason: Wants to order: Comet Kids Trouser, size 1-2 years \(check the size\).*BDG Hoodie/);
    expect(second!.said).toContain("*Comet Kids Trouser*");
    for (const [text, heard] of [["L ki jagah M kar dein", /M\b/], ["order cancel kar dein", /cancel/i], ["chest 42 hai", /chest/i]] as const) {
      const [one] = await after(text);
      expect(one!.alert, text).toMatch(heard);
      expect(one!.said, text).not.toMatch(ASKS_SIZE);
    }
  });

  it("is an answer as always when they ask something else", async () => {
    const [jackets] = await after("bachon ki jacket bhi dikhao");
    expect(jackets!.said).toContain("*Kids Winter Jacket*");
    expect(jackets!.alert).toBe("");
  });

  it("is no order when they turn it down", async () => {
    const [, no] = await talk(["bdg hoodie hai?", "nahi rehne dein"]);
    expect(no!.handoffs).toEqual([]);
    expect(no!.said).not.toContain("order request");
  });
});

describe("pictures without a word", () => {
  const picture = (...answers: Response[]): Said => ({ ...PICTURE, text: "", answers });
  const unknown = () => reply({ messages: ["Ye hamare paas nahi mil raha."], picture: { kind: "other", pieces: [], text: "", note: "a shop" } });

  it("sent in one go get one answer", async () => {
    const replies = await talk([picture(unknown(), unknown(), unknown()), picture(unknown(), unknown(), unknown()), picture(unknown(), unknown(), unknown())]);
    expect(replies.map(({ said }) => Boolean(said))).toEqual([true, false, false]);
    expect(replies.slice(1).map(({ alert }) => alert)).toEqual(["", ""]);
  });
});

describe("words that point at pieces", () => {
  it("come with pieces, also when the model forgets them", async () => {
    const empty = () => reply({ messages: ["Ji bilkul, ye dekhein 👇"] });
    const [hoodies, nothing] = await talk([{ text: "hoodie dikhao", answers: [empty()] }, { text: "shukriya, kuch acha batao", answers: [empty(), empty()] }]);
    expect(hoodies!.said).toMatch(/👇[^]*\*BDG Hoodie\*[^]*\*Zara Hoodie\*/);
    expect(nothing!.said).not.toContain("ye dekhein 👇");
  });
});
