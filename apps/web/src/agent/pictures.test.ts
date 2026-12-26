import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { askedInVideo, buysPicture, cardsInVideo, differentPieces, namedInPicture, pickedInVideo, pictureReason, unsureReply, whichInVideo, withoutSizeQuestion } from "./pictures";
import { hoodie as shopHoodie } from "./test-chat";

const piece = (sku: string, name: string, category: string, color: string | null = null): CatalogItem => ({
  id: sku, sku, name, category, color, description: "", material: null, styleTags: [], aliases: [], pricePkr: 2500, createdAt: "2026-12-01T00:00:00Z", variants: [], imagePaths: [], aiText: "",
});
const jeans = piece("LE49", "Levi's 511 Mid Blue Jeans", "jeans", "Mid Blue");
const other = piece("LE20", "Levi's 501 Black Jeans", "jeans", "Black");
const bdg = piece("BDG01", "BDG Hoodie", "hoodie");
const puffer = piece("NAU02", "Nautica Puffer (FS) Puffer Jacket", "jacket");
const catalog = [jeans, other, bdg, puffer];
const named = (text: string) => catalog.filter((item) => namedInPicture(text, item, catalog)).map(({ sku }) => sku);

describe("namedInPicture", () => {
  it.each([
    ["Levi's 511 original", ["LE49"]],
    ["LEVIS 511 | fresh stock", ["LE49"]],
    ["BDG hoodies only 2500/-", ["BDG01"]],
    ["Code NAU02 Rs 7,000", ["NAU02"]],
    // A brand alone, a kind alone and the video's own words name no piece.
    ["Levi's", []],
    ["bdg", []],
    ["Winter hoodies new stock, follow for more", []],
    ["", []],
  ])("reads %j", (text, expected) => expect(named(text)).toEqual(expected));
});

describe("unsureReply", () => {
  const teamLine = "I've asked our team which piece it is.";
  const reply = (messages: string[], cards = true, language: "en" | "roman_ur" | "ur" = "en") => unsureReply(messages, { cards, language, teamLine });

  it("takes out what nobody has checked, and says the team looks at it", () => {
    expect(reply(["Hello! I'm the shop's assistant. We don't have that exact green hoodie right now, but these are the closest ones we have 👇", "Do you like any of these?"])).toEqual([
      "Hello! I'm the shop's assistant. These are the closest I have 👇",
      `Do you like any of these? ${teamLine}`,
    ]);
    expect(reply(["We have this green hoodie available 👇"])).toEqual([`These are the closest I have 👇 ${teamLine}`]);
    expect(reply(["That looks like a green hoodie. Here is the piece from your photo 👇"])).toEqual([`That looks like a green hoodie. These are the closest I have 👇 ${teamLine}`]);
  });

  it("does so in Roman Urdu and Urdu", () => {
    expect(reply(["Ji bilkul, ye rahi aap ki hoodie 👇", "Size kya chahiye?"], true, "roman_ur")).toEqual(["Is se milte julte ye hain 👇", `Size kya chahiye? ${teamLine}`]);
    expect(reply(["Ye hoodie abhi available nahi hai. Ye dekhein 👇"], true, "roman_ur")).toEqual([`Ye dekhein 👇 ${teamLine}`]);
    expect(reply(["یہ ہوڈی ہمارے پاس موجود ہے 👇", "کون سا سائز چاہیے؟"], true, "ur")).toEqual(["اس سے ملتے جلتے یہ ہیں 👇", `کون سا سائز چاہیے؟ ${teamLine}`]);
  });

  it("leaves an honest reply as it is", () => {
    const honest = ["That looks like a green hoodie. The closest I have 👇", "Our team is checking the picture. Is it one of these?"];
    expect(reply(honest)).toEqual(honest);
    // Without cards there is nothing to point at.
    expect(reply(["Nice hoodie!"], false)).toEqual([`Nice hoodie! ${teamLine}`]);
    expect(reply(["Which colour is it?"])).toEqual(["These are the closest I have 👇", `Which colour is it? ${teamLine}`]);
  });
});

describe("the pieces in a video", () => {
  it("are listed once each, without the prices and addresses written over them", () => {
    expect(differentPieces(["grey puffer jacket", " green  hoodie Rs 2,500", "grey Nautica puffer jacket", "Hoodie green", "Levi's 511 jeans @shop.lahore 1800/-", " "])).toEqual([
      "grey Nautica puffer jacket",
      "green hoodie",
      "Levi's 511 jeans",
    ]);
  });

  it("are named when we ask which one they want", () => {
    expect(whichInVideo(["grey puffer jacket", "green hoodie"], "en")).toBe("I can see these in your video: grey puffer jacket, green hoodie. Which one do you want?");
    expect(whichInVideo(["a", "b", "c", "d", "e"], "roman_ur")).toBe("Aap ki video mein ye nazar aa rahe hain: a, b, c, d aur bhi. Aap ko kaunsa piece chahiye?");
    expect(whichInVideo(["grey puffer jacket", "green hoodie"], "ur")).toContain("کون سا پیس چاہیے؟");
  });

  it("are read back from that question", () => {
    for (const language of ["en", "roman_ur", "ur"] as const) {
      expect(askedInVideo(["Salam!", `${whichInVideo(["grey puffer jacket", "green hoodie"], language)}\n\nMaine team se pooch liya hai.`])).toEqual(["grey puffer jacket", "green hoodie"]);
      expect(askedInVideo([whichInVideo(["a", "b", "c", "d", "e"], language)])).toEqual(["a", "b", "c", "d"]);
    }
    expect(askedInVideo(["Ji, ye dekhein 👇", "Aap ko kaunsa piece chahiye?"])).toEqual([]);
    // A comma in what the model calls a piece would make two of it.
    expect(differentPieces(["black jacket, white logo", "blue jeans"])).toEqual(["black jacket white logo", "blue jeans"]);
  });

  it("are picked by place, all at once, or by what they are", () => {
    const pieces = ["grey Nautica puffer jacket", "green hoodie", "blue jeans"];
    const [jacket, green, blue] = pieces;
    for (const words of ["doosri wali", "2", "second one", "دوسری والی", "hoodie wali, L", "the green one"]) expect(pickedInVideo(words, pieces), words).toEqual([green]);
    for (const words of ["pehli wali L", "1", "jacket wali M mein", "nautica"]) expect(pickedInVideo(words, pieces), words).toEqual([jacket]);
    for (const words of ["last wali", "jeans wali, 32", "navy wali"]) expect(pickedInVideo(words, pieces), words).toEqual([blue]);
    expect(pickedInVideo("sab", pieces)).toEqual(pieces);
    for (const words of ["", "5", "kitne ki hai?", "zara hoodie", "black trouser hai?", "delivery kitne din mein?"]) expect(pickedInVideo(words, pieces), words).toEqual([]);
    expect(pickedInVideo("doosri wali", [])).toEqual([]);
  });

  it("have the card that went with the question, when it can only be for one of them", () => {
    expect([...cardsInVideo(["green hoodie", "blue jeans"], [shopHoodie])]).toEqual([["green hoodie", shopHoodie]]);
    expect([...cardsInVideo(["green Zara hoodie", "grey BDG hoodie"], [shopHoodie])]).toEqual([["grey BDG hoodie", shopHoodie]]);
    expect(cardsInVideo(["green hoodie", "black hoodie"], [shopHoodie]).size).toBe(0);
    // Recorded in a colour the model saw differently.
    expect(cardsInVideo(["green hoodie", "blue jeans"], [{ ...shopHoodie, color: "Brown" }]).size).toBe(1);
  });

  it("come before their size", () => {
    expect(withoutSizeQuestion(["This is our BDG Hoodie 👇 What size do you need?", "Which size do you wear?"])).toEqual(["This is our BDG Hoodie 👇"]);
    expect(withoutSizeQuestion(["Ji, ye hamari hoodie hai ❤️ Aap ka size kya hai?"])).toEqual(["Ji, ye hamari hoodie hai ❤️"]);
    expect(withoutSizeQuestion(["یہ ہماری ہوڈی ہے 👇 آپ کو کون سا سائز چاہیے؟"])).toEqual(["یہ ہماری ہوڈی ہے 👇"]);
  });
});

it("tells the team what the picture shows and what is written in it", () => {
  expect(pictureReason({ shows: "green hoodie", text: "" }, false)).toBe("Sent a picture, which piece is it? green hoodie");
  expect([true, false].map((buys) => buysPicture(pictureReason({ shows: "green hoodie", text: "" }, buys)))).toEqual([true, false]);
  expect(pictureReason({ shows: "light blue jeans", text: "Levi's\noriginal" }, true)).toBe(`Sent a picture, which piece is it? light blue jeans (written in it: "Levi's original"). They'd like to buy it`);
});
