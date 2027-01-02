import { describe, expect, it } from "vitest";
import { item } from "../agent/test-chat";
import { isOfFabric, looksOf } from "./words";
import { claimsAny, gapLine, gapsAmongKinds, gapsOf, honest, onlyWishes, untold, wishesIn, wishLabel, withoutClaims } from "./wishes";

const piece = (n: number, name: string, facts?: string[]) => ({ ...item(`${n}`.repeat(8), name, "sweatshirt", ["L"]), facts });
const round = piece(1, "Norda Sweatshirt", ["Fleece, round neck"]);
const nike = piece(2, "Nike Sweatshirt", ["Fleece, round neck"]);
const collar = piece(3, "Zara Polo Sweatshirt", ["Cotton, collar"]);
const bare = piece(4, "Norda Top");

const wish = wishesIn("fleece collar wali");
const states = (pieces: Parameters<typeof gapsOf>[0], text: string) => gapsOf(pieces, wishesIn(text)).map((gap) => `${wishLabel(gap.wish, "en")}: ${gap.state}`);

describe("what they want a piece to be", () => {
  it("reads every wish of a message", () => {
    expect(wishesIn("large fleece shirts, collar wali, brown ya black, Levi's ya Nike ka logo").map((one) => wishLabel(one, "roman_ur"))).toEqual(["fleece", "collar", "Levi's ya Nike"]);
    // Either will do: no piece has both.
    expect(wishesIn("round neck ya v neck").map((one) => wishLabel(one, "en"))).toEqual(["round neck or V neck"]);
    expect(wishesIn("black jeans 32")).toEqual([]);
  });

  it("knows a question about wishes alone", () => {
    expect(onlyWishes("full sleeves fleece")).toBe(true);
    expect(onlyWishes("nike")).toBe(false);
    expect(onlyWishes("")).toBe(false);
  });
});

describe("what the pieces shown don't have", () => {
  it("tells no from not written down", () => {
    expect(states([round, nike], "fleece collar wali")).toEqual(["collar: no"]);
    expect(states([bare], "fleece collar wali")).toEqual(["fleece: unsure", "collar: unsure"]);
    expect(states([round], "round neck full sleeves")).toEqual(["full sleeves: unsure"]);
  });

  it("finds none when one of them is all of it", () => {
    expect(states([round, collar], "fleece round neck")).toEqual([]);
    expect(states([], "fleece")).toEqual([]);
  });

  it("notices wishes that only different pieces have", () => expect(states([round, collar], "fleece collar wali")).toEqual(["fleece: apart", "collar: apart"]));

  it("takes no neck or fabric from the name of a brand", () => {
    const named = (name: string, kind: string) => item("6".repeat(8), name, kind, ["L"]);
    const collar = (name: string, kind: string) => looksOf(named(name, kind)).has.has("collar");
    expect([collar("US Polo Assassins Sweat Shirt", "sweatshirt"), collar("Polo Quater Zip Sweater", "sweater"), collar("Polo Cotton Trouser", "trouser"), collar("Polo Club T Shirt", "t-shirt")]).toEqual([false, false, false, false]);
    expect([collar("Norda Polo", "polo shirt"), collar("Norda Rugby Polo", "rugby shirt"), collar("Norda (Polo) Shirt", "shirt")]).toEqual([true, true, true]);
    expect(isOfFabric(named("Cotton On Sweat Shirt", "sweatshirt"), "cotton")).toBeUndefined();
    expect(isOfFabric(named("Denim Tears (Tracksuit)", "tracksuit"), "denim")).toBeUndefined();
    expect(isOfFabric(named("Norda Cotton Pant", "pants"), "cotton")).toBe(true);
  });

  it("leaves it open whether a jacket with the till's HS has half sleeves or none", () => {
    const sleeves = (name: string, kind: string) => { const { has, hasNot } = looksOf(item("7".repeat(8), name, kind, ["L"])); return [has.has("halfsleeves"), hasNot.has("fullsleeves")]; };
    expect(sleeves("Norda Puffer Jacket (HS)", "jacket")).toEqual([false, true]);
    expect(sleeves("Norda Casual Shirt (HS)", "casual shirt")[0]).toBe(true);
  });

  it("knows that jeans have no collar, and looks at each wish alone when they ask for several kinds", () => {
    const jeans = { ...item("5".repeat(8), "Plain Jeans", "jeans", ["32"]) };
    expect(states([jeans], "collar wali")).toEqual(["collar: no"]);
    const wishes = wishesIn("fleece shirt aur jeans, collar wali");
    expect(gapsAmongKinds([round, jeans], wishes).map((gap) => `${wishLabel(gap.wish, "en")}: ${gap.state}`)).toEqual(["collar: no"]);
  });

  it("takes a piece without a brand in its name for another brand", () => expect(states([bare], "nike")).toEqual(["Nike: no"]));
});

describe("a reply that says so", () => {
  const gaps = gapsOf([round], wish);

  it("names what is missing and what it has instead", () => {
    expect(gapLine(gaps, [round], "roman_ur")).toBe("Collar wali abhi nahi hai, ye round neck hain.");
    expect(gapLine(gaps, [round], "en")).toBe("Sorry, we have none of these with a collar right now: they're round neck.");
    expect(gapLine(gaps, [round], "ur")).toContain("کالر والی ابھی نہیں ہے");
  });

  it("leaves to the team what nobody wrote down", () => {
    const line = gapLine(gapsOf([bare], wish), [bare], "roman_ur");
    expect(line).toContain("team check kar legi");
    expect(line).not.toMatch(/abhi nahi hai/);
  });

  it.each([
    ["Collar wali nahi hai, ye dekhein 👇", true],
    ["Ye sab round neck hain 👇", true],
    ["Ji, ye dekhein 👇", false],
    ["Collar wali bhi hain. Ye dekhein 👇", false],
  ])("hears whether %j tells them", (text, told) => expect(untold(text, gaps)).toHaveLength(told ? 0 : 1));

  it("is satisfied by every line it writes itself", () => {
    for (const [pieces, text] of [[[round], "fleece collar wali"], [[bare], "fleece collar wali full sleeves"], [[round, collar], "fleece collar wali"], [[round], "nike ya levis"]] as const)
      for (const language of ["en", "roman_ur", "ur"] as const) {
        const found = gapsOf(pieces, wishesIn(text));
        const line = gapLine(found, pieces, language);
        expect([line, untold(line, found), claimsAny(line, found)]).toEqual([line, [], false]);
      }
  });

  it("takes out a claim that isn't so, and no other word", () => {
    expect(withoutClaims("Ji bilkul, collar wali hain. Ye dekhein 👇", gaps)).toBe("Ye dekhein 👇");
    expect(withoutClaims("Ye\nfleece hain", gaps)).toBe("Ye\nfleece hain");
    // Neither yes nor no, when nobody wrote it down.
    expect(claimsAny("Collar nahi hai.", gapsOf([bare], wish))).toBe(true);
    expect(claimsAny("Collar wali chahiye?", gaps)).toBe(false);
  });

  it("puts a reply right", () => {
    expect(honest(["Ji, collar wali hain! Ye dekhein 👇", "Size?"], gaps, [round], "roman_ur")).toEqual(["Collar wali abhi nahi hai, ye round neck hain. Ye dekhein 👇", "Size?"]);
    expect(honest(["Collar wali nahi hai, ye dekhein 👇"], gaps, [round], "roman_ur")).toEqual(["Collar wali nahi hai, ye dekhein 👇"]);
  });
});
