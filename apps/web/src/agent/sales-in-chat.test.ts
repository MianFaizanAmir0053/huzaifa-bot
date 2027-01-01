import { describe, expect, it } from "vitest";
import { chat, item, type Said } from "./test-chat";

// Selling like a good salesperson: what is worn with a piece, one thing more once the team has the order, a first look
// at the shop, something cheaper; and letting go when they don't want any (catalog/outfit.ts, offers.ts).

const SITE = "https://shop.example";
const NOW = "2026-09-28T15:59:30Z";
const ask = ["Ask us"];
const piece = (n: number, sku: string, name: string, category: string, pricePkr: number, sizes = ask) => ({
  ...item(`${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`, name, category, sizes), sku, pricePkr,
});
const shop = [
  piece(1, "TRS01", "Comet Kids Trouser", "trouser", 1250),
  piece(2, "SWT01", "Kids Star Sweat Shirt", "sweatshirt", 1150),
  piece(3, "TEE01", "Kids Rocket T Shirt", "t-shirt", 1600, ["5-6Y", "8Y", "10-12Y"]),
  piece(4, "JKT01", "Kids Winter Jacket", "jacket", 3750),
  piece(5, "HOD01", "Arrow Hoodie", "hoodie", 2500, ["S", "M", "L"]),
  piece(6, "HOD02", "Comet Hoodie", "hoodie", 2900),
  piece(7, "JNS01", "Arrow Blue Jeans", "jeans", 2700, ["30", "32", "34"]),
  piece(8, "TRO01", "Plain Trouser", "trouser", 1950),
  piece(9, "TSH01", "Nimbus T Shirt", "t-shirt", 1100),
  piece(10, "SWE01", "Plain Sweat Shirt", "sweatshirt", 1900),
  piece(11, "SOC01", "Ankle Socks", "socks", 250),
  piece(13, "SHI01", "Casual Check Shirt", "casual shirt", 2400),
];
const talk = (...messages: Said[]) => chat(messages, shop, SITE, { teamStays: true, tillAt: NOW });
const last = <T>(list: T[]) => list.at(-1)!;

const ordered: Said[] = ["arrow hoodie hai?", "L order kar dein"];
const forKids: Said[] = ["do bachon ke kapre chahiye, ek 2 saal ka hai aur ek 6 saal ka", "comet kids trouser", "1-2 years"];
const OFFER = /\nIs ke saath ye bhi acha lagega:\n(?:• [^\n]+\n)+\nPasand aaye to naam likh dein, isi order request mein add ho jayega\.$/;
const ADDED = /^One more piece for their order request\n/;

describe("what goes with a piece", () => {
  it("stands below its card: worn with it, never more of the same", async () => {
    const [card] = await talk("arrow hoodie hai?");
    expect(card!.said).toMatch(/\nIs ke saath ye bhi acha lagega:\n• Arrow Blue Jeans – Rs 2,700 – https:\/\/shop\.example\/product\/jns01\n• Casual Check Shirt – /);
    expect(card!.said).not.toMatch(/• Comet Hoodie|• Kids /);
  });

  it("is shown when they ask for it", async () => {
    const { said } = last(await talk("arrow hoodie hai?", "is ke saath kya pehnun?"));
    expect(said).toMatch(/^Ji, is ke saath ye acha lagega 👇/);
    expect(said).toContain("*Arrow Blue Jeans*");
    expect(said).not.toMatch(/Hoodie\*\n|Kids/);
  });

  it("is something cheaper that does the same job when the price is too much", async () => {
    const { said } = last(await talk("arrow hoodie hai?", "bohat mehnga hai"));
    expect(said).toContain("*Plain Sweat Shirt*\nQeemat: Rs 1,900");
  });
});

describe("one thing more, once the team has the order", () => {
  it("is offered below the order's state, with prices, twice in a chat at most", async () => {
    const [, first, second, third, fourth] = await talk(...ordered, "pehla wala bhi", "32", "nimbus t shirt bhi");
    expect(first!.said).toMatch(OFFER);
    expect(first!.said).not.toMatch(/• (?:Arrow|Comet) Hoodie/);
    // Nothing but its size was missing: the L was for the hoodie, trousers go by the waist.
    expect(second!.said).toMatch(/^Achi choice 👍 \*Plain Trouser\* ka kaunsa size chahiye\?/);
    expect(second!.alert).toBe("");
    expect(third!.alert).toMatch(ADDED);
    expect(third!.alert).toContain("Reason: Wants to order: Plain Trouser, size M (check the size); Arrow Hoodie, size L\n");
    expect(third!.said).toContain("Pehle wali request bhi saath hai: *Arrow Hoodie*, L size");
    expect(third!.said).toMatch(OFFER);
    expect(fourth!.alert).toMatch(ADDED);
    expect(fourth!.said).not.toMatch(OFFER);
  });

  it.each([
    ["socks bhi", "Ankle Socks;"],
    ["doosri wali bhi kar dein", "Ankle Socks;"],
    ["trouser 34 aur socks bhi", "Plain Trouser, size M (check the size); Ankle Socks;"],
    ["casual check shirt bhi", "Casual Check Shirt, size L (check the size);"],
  ])("is added to the same request: %s", async (words, reason) => {
    const { said, alert } = last(await talk(...ordered, words));
    expect(said).toMatch(/^Aap ki order request mil gayi 👍/);
    expect(alert).toMatch(ADDED);
    expect(alert).toContain(`Reason: Wants to order: ${reason} Arrow Hoodie, size L\n`);
  });

  it("takes both, and asks only for the size that is missing", async () => {
    const [both, size] = (await talk(...ordered, "dono", "32")).slice(2);
    expect(both!.alert).toContain("Reason: Wants to order: Ankle Socks; Arrow Hoodie, size L\n");
    expect(both!.said).toMatch(/\nAchi choice 👍 \*Plain Trouser\* ka kaunsa size chahiye\? [^\n]*$/);
    expect(size!.alert).toContain("Reason: Wants to order: Plain Trouser, size M (check the size); Ankle Socks; Arrow Hoodie, size L\n");
  });

  it("keeps a size with the piece it follows, without an \"aur\" between two", async () => {
    const { said, alert } = last(await talk(...ordered, "trouser 34 socks"));
    expect(alert).toContain("Reason: Wants to order: Plain Trouser, size M (check the size); Ankle Socks; Arrow Hoodie, size L\n");
    expect(said).not.toContain("kaunsa size");
  });

  it("is turned down by name, while a no to the piece they ordered goes to the team", async () => {
    const offered = last(await talk(...ordered, "jeans nahi chahiye"));
    expect(offered.said).toMatch(/^Theek hai 👍\n\n/);
    expect(offered.alert).toBe("");
    const dropped = last(await talk(...ordered, "hoodie nahi chahiye ab"));
    expect(dropped.said).toBe("Theek hai, team ko bata diya hai ke *Arrow Hoodie* ki request cancel karni hai. Wo isi chat mein confirm karegi.");
    expect(dropped.alert).toContain("Reason: Wants to cancel their order: Arrow Hoodie, size L\n");
    const other = last(await talk(...ordered, "L nahi chahiye XL kar dein"));
    expect(other.alert).toContain("Reason: Wants to change their order: Arrow Hoodie, size L\n");
  });

  it("gives way to a wish to see others", async () => {
    for (const words of ["ye nahi chahiye aur dikhao", "aur kuch nahi hai?"]) expect(last(await talk(...ordered, words)).said, words).toContain("*Comet Hoodie*");
  });

  it("asks which one when a yes may mean either, and only once", async () => {
    expect(last(await talk(...ordered, "haan", "haan")).said).not.toContain("Kaunsa add karun");
    const { said, alert } = last(await talk(...ordered, "haan"));
    expect(said).toBe("Ji zaroor 😊 Kaunsa add karun? Bas naam likh dein.\n\n• Plain Trouser – Rs 1,950 – https://shop.example/product/tro01\n• Ankle Socks – Rs 250 – https://shop.example/product/soc01");
    expect(alert).toBe("");
  });

  it("may also be a piece they were shown since", async () => {
    const [card, added] = (await talk(...ordered, "jeans dikhao", "ye bhi 32 mein")).slice(2);
    expect(card!.said).toContain("*Arrow Blue Jeans*");
    expect(added!.alert).toContain("Reason: Wants to order: Arrow Blue Jeans, size 32; Arrow Hoodie, size L\n");
    const [cards, second] = (await talk(...ordered, "dono dikhao", "doosra wala bhi kar dein")).slice(2);
    expect(cards!.said).toMatch(/1\. \*Plain Trouser\*[^]*2\. \*Ankle Socks\*/);
    expect(second!.alert).toContain("Reason: Wants to order: Ankle Socks; Arrow Hoodie, size L\n");
  });

  it("is the same piece for the other child as well", async () => {
    const [request, sibling] = (await talk(...forKids, "6 saal bhi")).slice(2);
    expect(request!.said).toContain('6 saal wale bachay ke liye bhi yehi chahiye to bas "6 saal bhi" likh dein.');
    expect(sibling!.said).toMatch(/^Aap ki order request mil gayi 👍\n\n\*Comet Kids Trouser\* \(TRS01\)\nSize: 5-6 years\n/);
    expect(sibling!.alert).toContain("Reason: Wants to order: Comet Kids Trouser, size 5-6 years (check the size); Comet Kids Trouser, size 1-2 years");
    expect(sibling!.said).not.toMatch(/• (?:Arrow|Nimbus|Plain|Casual)/);
  });
});

describe("no", () => {
  it.each(["nahi bas", "bas itna hi", "nahi chahiye", "nahi rehne dein"])("is taken for an answer, and the order stays: %s", async (words) => {
    const { said, alert } = last(await talk(...ordered, words));
    expect(said).toBe("Theek hai 👍\n\n*Order status*: request team ke paas hai ✅ confirm hona baqi ⏳");
    expect(alert).toBe("");
  });

  it("ends the offers", async () => {
    const { said, alert } = last(await talk(...ordered, "nahi bas", "nimbus t shirt bhi"));
    expect(alert).toMatch(ADDED);
    expect(said).not.toMatch(OFFER);
  });

  it("is none of the order's own matters: its size, its state, thanks, cancelling it", async () => {
    const after = async (words: string) => last(await talk(...ordered, words));
    for (const words of ["L size hi bhejna", "L"]) expect((await after(words)).said).toMatch(/^Ji, aap ki order request team ke paas hai 👍\n+\*Arrow Hoodie\*, L size\n/);
    expect((await after("M kar dein")).alert).toMatch(/^Their order request has changed\n/);
    expect((await after("ok shukriya")).said).toBe("Shukriya 😊 Confirm hote hi isi chat mein bata denge.");
    expect((await after("order cancel kar dein")).alert).toMatch(/^They want to cancel their order request\n/);
  });

  it("is never pressed: who wants to think about it may", async () => {
    for (const words of ["soch ke batata hun", "ghar mein pooch kar batati hun"])
      expect(last(await talk("arrow hoodie hai?", words)).said).toBe("Ji bilkul, aaram se dekh lein 😊 Jab decide kar lein to yahin likh dein.");
  });
});

describe("a first look at the shop", () => {
  it("comes with the answer to a bare hello, once", async () => {
    const [hello, again] = await talk("assalam o alaikum", "assalam o alaikum");
    expect(hello!.said).toMatch(/^Walaikum assalam![^]*\nYe abhi stock mein hain:\n(?:• [^\n]+ – Rs [\d,]+ – https:\/\/shop\.example\/product\/\w+\n){3}\n?Poora catalog yahan dekhein: https:\/\/shop\.example$/);
    expect(hello!.said).not.toMatch(/Socks|Kids/);
    expect(again!.said).not.toContain("Ye abhi stock mein hain");
    expect(last(await talk("assalam o alaikum, hoodie hai?")).said).not.toContain("Ye abhi stock mein hain");
  });

  it("is what they get who want to see anything, and the next ones after it", async () => {
    const [look, more] = await talk("kuch acha sa dikhao", "aur dikhao");
    const cards = (said: string) => [...said.matchAll(/^(?:\d\. )?\*([^*]+)\*$/gm)].map((match) => match[1]);
    expect(cards(look!.said)).toHaveLength(3);
    expect(cards(more!.said)).toHaveLength(3);
    expect(cards(more!.said).filter((name) => cards(look!.said).includes(name))).toEqual([]);
    expect(cards(last(await talk("bachon ke liye kuch dikhao")).said).every((name) => /kids/i.test(name!))).toBe(true);
  });
});

describe("a waist that no piece comes in", () => {
  it("is answered with the sizes there are", async () => {
    for (const words of ["33", "meri waist 33 hai"]) expect(last(await talk("arrow blue jeans hai?", words)).said).toMatch(/^\*Arrow Blue Jeans\* 33 size mein nahi aata, lekin 30, 32 aur 34 size available hain\./);
  });
});
