import { describe, expect, it } from "vitest";
import type { Language } from "@huzaifa/contracts";
import type { CatalogItem } from "../catalog/search";
import { categoryOf, tokenize } from "../catalog/vocabulary";
import { sizePicker } from "../storefront/sizes";
import { asksSize } from "./fit";
import type { StoredMessage } from "./memory";
import { asksTheirSize, askTheirSize, comesBackLater, mayOffer, offerIn, onlyTakes, onlyThanks, orderOffer, saysEnough, takenOf, turnsDown, whichOffered, type Offer } from "./offers";
import { asksWhich } from "./places";

const item = (sku: string, name: string, category: string, pricePkr: number, sizes: string[], over: Partial<CatalogItem> = {}): CatalogItem => ({
  id: `id-${sku}`,
  sku,
  name,
  category,
  description: "",
  color: null,
  material: null,
  styleTags: [],
  aliases: [],
  pricePkr,
  createdAt: "2026-11-01T00:00:00Z",
  variants: sizes.map((size) => ({ size, normalizedSize: size.toUpperCase(), stockQty: 4 })),
  imagePaths: [],
  aiText: "",
  ...over,
});

// "Ask us": nobody has recorded its sizes.
const hoodie = item("HD01", "Plain Fleece Hoodie", "hoodie", 2_400, ["Ask us"]);
const jeans = item("JN01", "Blue Denim Jeans", "jeans", 2_700, ["30", "32"]);
const shirt = item("SH01", "Check Shirt", "shirt", 1_950, ["M", "L", "XL"], { color: "Grey" });
const trouser = item("KT01", "Kids Cotton Trouser", "trouser", 1_200, ["5-6Y", "9-10Y"]);
const sweater = item("KS01", "Kids Wool Sweater", "sweater", 1_600, ["Ask us"]);
const pants = item("CP01", "Cargo Pants", "pants", 2_300, ["Ask us"]);
// Not in the order they are offered in.
const catalog = [trouser, shirt, hoodie, jeans, sweater, pants];
const isForKids = (piece: CatalogItem) => piece === trouser || piece === sweater;
const site = "https://shop.test";
const LANGUAGES = ["en", "roman_ur", "ur"] as const;

const sent = (...texts: string[]) => texts.map((text) => ({ text }));
const read = (replies: { text: string }[][], ordered: CatalogItem[] = [trouser]) => offerIn(replies, catalog, ordered, isForKids);

// What the orchestrator looks up in the catalog, in small: for each part that names a piece, those that fit it.
const wordsOf = (piece: CatalogItem) => tokenize(`${piece.name} ${piece.category} ${piece.color ?? ""}`);
const named = (words: string) => (among: readonly CatalogItem[]) =>
  words.split(/\s+(?:aur|and|اور)\s+|,/).flatMap((part) => {
    const telling = tokenize(part).filter((word) => categoryOf(word) || among.some((piece) => wordsOf(piece).includes(word)));
    return telling.length ? [among.filter((piece) => telling.every((word) => wordsOf(piece).includes(word) || categoryOf(word) === categoryOf(piece.category)))] : [];
  });
const take = (offer: Offer, words: string) => takenOf(offer, words, named(words));

describe("orderOffer", () => {
  const OFFERS: Record<Language, string[]> = {
    en: [
      "Goes well with it:",
      `• Blue Denim Jeans – Rs 2,700 – ${site}/product/jn01`,
      `• Check Shirt (Grey) – Rs 1,950 – ${site}/product/sh01`,
      "",
      'Want the same one for the 6-year-old too? Just write "6 years too".',
      "",
      "Like one? Write its name here and it goes into the same order request.",
      "Add Rs 500 more and delivery is free.",
    ],
    roman_ur: [
      "Is ke saath ye bhi acha lagega:",
      `• Blue Denim Jeans – Rs 2,700 – ${site}/product/jn01`,
      `• Check Shirt (Grey) – Rs 1,950 – ${site}/product/sh01`,
      "",
      '6 saal wale bachay ke liye bhi yehi chahiye to bas "6 saal bhi" likh dein.',
      "",
      "Pasand aaye to naam likh dein, isi order request mein add ho jayega.",
      "Rs 500 ka kuch aur lein to delivery free hai.",
    ],
    ur: [
      "اس کے ساتھ یہ بھی اچھا لگے گا:",
      `• Blue Denim Jeans – Rs 2,700 – ${site}/product/jn01`,
      `• Check Shirt (Grey) – Rs 1,950 – ${site}/product/sh01`,
      "",
      '6 سال والے بچے کے لیے بھی یہی چاہیے تو بس "6 سال بھی" لکھ دیں۔',
      "",
      "پسند آئے تو نام لکھ دیں، اسی آرڈر ریکویسٹ میں شامل ہو جائے گا۔",
      "Rs 500 کا کچھ اور لیں تو ڈیلیوری مفت ہے۔",
    ],
  };
  it.each(LANGUAGES)("offers pieces, the same for the other child and the way to free delivery (%s)", (language) => {
    expect(orderOffer({ language, items: [jeans, shirt], siblingAge: 6, toFreeDelivery: 500, siteUrl: site })).toEqual({ text: OFFERS[language].join("\n"), productIds: [jeans.id, shirt.id] });
  });

  it("leaves out what doesn't apply", () => {
    expect(orderOffer({ language: "roman_ur", items: [shirt] })).toEqual({
      text: "Is ke saath ye bhi acha lagega:\n• Check Shirt (Grey) – Rs 1,950\n\nPasand aaye to naam likh dein, isi order request mein add ho jayega.",
      productIds: [shirt.id],
    });
    // For the other child alone there is no name to write, and nothing that brings them to free delivery.
    expect(orderOffer({ language: "roman_ur", items: [], siblingAge: 6, toFreeDelivery: 500, siteUrl: site })).toEqual({ text: OFFERS.roman_ur[4], productIds: [] });
  });

  it("is nothing without a piece or another child", () => {
    for (const language of LANGUAGES) expect(orderOffer({ language, items: [], toFreeDelivery: 500, siteUrl: site }), language).toBeNull();
  });
});

describe("offerIn", () => {
  it.each(LANGUAGES)("reads the offer back, its pieces in the order listed (%s)", (language) => {
    for (const siteUrl of [site, undefined]) {
      for (const items of [[jeans, shirt], [shirt, jeans]]) {
        const { text } = orderOffer({ language, items, siblingAge: 6, toFreeDelivery: 500, siteUrl })!;
        expect(read([sent(text)]), text).toEqual({ pieces: items, sibling: { age: 6, piece: trouser }, asked: false });
      }
    }
    const { text } = orderOffer({ language, items: [], siblingAge: 10 })!;
    expect(read([sent(text)])).toEqual({ pieces: [], sibling: { age: 10, piece: trouser }, asked: false });
  });

  it.each(LANGUAGES)("reads our question which one, and whether it was about one piece only (%s)", (language) => {
    expect(read([sent(whichOffered({ pieces: [jeans, shirt], sibling: { age: 6, piece: trouser }, asked: false }, language))])).toEqual({ pieces: [jeans, shirt], sibling: { age: 6, piece: trouser }, asked: false });
    const asked = read([sent(whichOffered({ pieces: [shirt], asked: false }, language))])!;
    expect(asked).toEqual({ pieces: [shirt], asked: true });
    // So a plain yes takes it now.
    for (const words of ["haan", "ji haan", "haan kar dein", "yes please", "sure", "zaroor", "ہاں", "ہاں کر دیں"]) expect(take(asked, words), words).toEqual({ pieces: [shirt] });
    for (const words of ["nahi", "nahi rehne dein", "abhi nahi", "no thanks", "نہیں"]) expect(take(asked, words), words).toEqual({ pieces: [] });
  });

  it("asks in so many words", () => {
    expect(whichOffered({ pieces: [jeans, shirt], asked: false }, "roman_ur")).toBe("Ji zaroor 😊 Kaunsa add karun? Bas naam likh dein.\n\n• Blue Denim Jeans – Rs 2,700\n• Check Shirt (Grey) – Rs 1,950");
    expect(whichOffered({ pieces: [shirt], asked: false }, "en")).toBe("• Check Shirt (Grey) – Rs 1,950\n\nShall I add this one too?");
  });

  it("tells two pieces of one name apart by their pages", () => {
    const twin = { ...shirt, id: "id-SH02", sku: "SH02", pricePkr: 2_250 };
    const text = whichOffered({ pieces: [shirt], asked: false }, "en", site);
    expect(text).toBe(`• Check Shirt (Grey) – Rs 1,950 – ${site}/product/sh01\n\nShall I add this one too?`);
    expect(offerIn([sent(text)], [twin, ...catalog], [trouser], isForKids)).toEqual({ pieces: [shirt], asked: true });
  });

  it("means the newest piece for kids in their order, if there is one", () => {
    const offer = [sent(orderOffer({ language: "en", items: [jeans], siblingAge: 6, siteUrl: site })!.text)];
    expect(read(offer, [hoodie, sweater, trouser])?.sibling).toEqual({ age: 6, piece: sweater });
    expect(read(offer, [hoodie])).toEqual({ pieces: [jeans], asked: false });
  });

  it("still stands after an answer without a piece, and no longer once other pieces were shown", () => {
    const [offer] = sent(orderOffer({ language: "roman_ur", items: [jeans, shirt], siteUrl: site })!.text);
    const answer = sent("Ji, cash on delivery available hai.");
    for (const replies of [[answer, [offer!]], [answer, answer, [offer!]], [[offer!, ...sent("*Kids Cotton Trouser* (KT01)\nSize: 5-6Y")]]]) expect(read(replies)?.pieces).toEqual([jeans, shirt]);
    for (const shown of ["*Cargo Pants*\nQeemat: Rs 2,300", `Ye bhi pasand aa sakte hain:\n• Cargo Pants – Rs 2,300 – ${site}/product/cp01`, "*Cargo Pants* stock mein hai."]) expect(read([sent(shown), [offer!]]), shown).toBeNull();
    expect(read([answer])).toBeNull();
    expect(read([])).toBeNull();
  });
});

describe("takenOf", () => {
  describe("of two pieces", () => {
    const two: Offer = { pieces: [jeans, shirt], asked: false };
    const TAKEN: [string, CatalogItem[], string[]][] = [
      ["the jeans by their place", [jeans], ["pehla", "pehla wala bhi", "pehli wali", "pehla wala 32 mein", "1 wala bhi", "first one", "first one please", "add the 1st one", "پہلا والا بھی"]],
      ["the shirt by its place", [shirt], ["doosri wali", "doosra bhi", "dusra wala bhi add kardo", "doosra wala L mein", "2", "last wala", "second one too", "2nd one please", "دوسرا والا بھی"]],
      [
        "the jeans by name",
        [jeans],
        [
          "jeans", "Jeans bhi", "blue jeans bhi", "blue wali", "jeans 32 mein", "jeans size 32 waist", "jeans 34 number bhi", "haan jeans 34", "ok jeans bhi", "jeans bhi krdo", "jeans bhi order kar dein", "jeans bhi pack kar dein",
          "jeans bhi chahiye", "mujhe jeans bhi chahiye", "jeans bhi leni hai", "jeans bhi le lunga", "want the jeans too", "add jeans size 32", "جینز بھی", "جینز بھی ایڈ کر دیں", "جینز بھی بھیج دیں",
        ],
      ],
      ["the shirt by name", [shirt], ["check shirt", "check shirt add kar dein", "shirt XL", "shirt L size mein bhej dein", "mujhe shirt bhi bhijwa dein", "shirt bhi add karwa dein", "please add the check shirt in L", "send the shirt too", "شرٹ بھی شامل کر دیں"]],
      ["the jeans by price", [jeans], ["2700 wali", "2,700 wali bhi", "2700", "۲۷۰۰ والی"]],
      ["the shirt by price", [shirt], ["1950 wali", "Rs 1950 wala add kar dein"]],
      [
        "both",
        [jeans, shirt],
        [
          "dono", "dono bhi", "ji dono", "dono kar dein", "dono add kar dein", "dono chahiye", "dono le lunga", "dono bhej do", "sab add kar dein", "both please", "i'll take both", "دونوں", "دونوں کر دیں", "دونوں شامل کر دیں",
          "1 aur 2", "jeans aur shirt", "jeans aur shirt dono", "jeans 32 aur shirt L", "jeans 32, shirt L", "dono add kar dein, jeans 32 aur shirt L",
        ],
      ],
    ];
    for (const [what, pieces, sentences] of TAKEN)
      it.each(sentences)(`takes ${what}: %j`, (words) => {
        expect(take(two, words)).toEqual({ pieces });
      });

    it.each(["haan", "ji haan", "han ji", "haan kar dein", "yes", "yes please", "sure", "zaroor", "ye bhi", "ye bhi kar dein", "ye bhi chahiye", "add kar dein", "theek hai add kar dein", "isko bhi daal dein", "this one too", "ہاں", "جی ہاں", "یہ بھی کر دیں"])(
      "asks which one after %j",
      (words) => {
        expect(take(two, words)).toEqual({ pieces: [], which: true });
      },
    );

    const NOTHING: [string, string[]][] = [
      ["they only acknowledge it", ["ok", "okay", "theek hai", "shukriya", "ji", "acha", "great", "ok thanks", "theek hai shukriya", "ٹھیک ہے", "شکریہ", "👍", ""]],
      [
        "it asks or tells something",
        [
          "jeans mere paas hain", "mere paas jeans hain", "jeans to mere paas pehle se hai", "blue jeans bhi hai", "ye bhi hai", "ye bhi milegi", "jeans bhi milegi", "jeans 32 mein hai", "jeans ka size kya hai", "jeans kaisi hai", "jeans bohat mehngi hai",
          "doosri wali achi hai", "jeans black mein", "shirt red mein hai", "shirt ki pic bhejein", "hoodie ki jagah jeans kar dein", "hoodie kab aayegi", "mera order kab aayega", "address likh lein", "aur dikhao", "جینز ہے",
        ],
      ],
      ["they don't want it", ["nahi", "nahi bas", "nahi chahiye", "bas itna hi", "dono nahi chahiye", "nahi rehne dein", "no thanks", "نہیں شکریہ"]],
    ];
    for (const [why, sentences] of NOTHING)
      it.each(sentences)(`takes nothing when ${why}: %j`, (words) => {
        expect(take(two, words)).toEqual({ pieces: [] });
      });
  });

  it("asks which one when a word fits several of them", () => {
    const grey = item("JN02", "Grey Denim Jeans", "jeans", 2_500, ["30"]);
    expect(take({ pieces: [jeans, grey], asked: false }, "jeans bhi")).toEqual({ pieces: [], which: true });
    expect(take({ pieces: [jeans, grey], asked: false }, "grey jeans bhi")).toEqual({ pieces: [grey] });
  });

  it("of one piece takes it when they say to add it, and asks after a plain yes", () => {
    const one: Offer = { pieces: [shirt], asked: false };
    for (const words of ["ye bhi", "haan ye bhi", "ye bhi kar dein", "ye bhi L mein kar dein", "add kar dein", "ye bhi lena hai", "shirt", "یہ بھی کر دیں"]) expect(take(one, words), words).toEqual({ pieces: [shirt] });
    expect(take(one, "haan")).toEqual({ pieces: [], which: true });
    for (const words of ["ok", "shukriya", "ye bhi hai", "nahi bas"]) expect(take(one, words), words).toEqual({ pieces: [] });
  });

  describe("for the other child", () => {
    const sibling = { age: 6, piece: trouser };
    const alone: Offer = { pieces: [], sibling, asked: false };
    const withPieces: Offer = { pieces: [jeans, shirt], sibling, asked: false };

    it.each([
      "6 saal bhi", "6 saal", "6 bhi", "6 sal bhi", "6 yrs too", "6 years", "6 year old too", "5-6 years too", "5-6 saal wala bhi", "6 saal wale ke liye bhi", "6 saal wala bhi bhej dein", "6 saal wali beti ke liye bhi", "6 saal ke bachay ke liye bhi chahiye", "haan 6 saal bhi kar dein",
      "doosre bachay ke liye bhi", "dusre bete ke liye bhi", "chotay bete ke liye bhi", "bari beti ke liye bhi", "us ke liye bhi kar dein", "uske liye bhi", "dono bachon ke liye kar dein", "for my other son too", "yes for both kids", "for him too",
      "6 سال بھی", "6 سال والے کے لیے بھی کر دیں", "دوسرے بچے کے لیے بھی", "چھوٹے بیٹے کے لیے بھی",
    ])("takes the same piece in that age: %j", (words) => {
      for (const offer of [alone, withPieces]) expect(take(offer, words)).toEqual({ pieces: [trouser], age: 6 });
    });

    it.each(["8 saal bhi", "5 saal bhi", "6 saal nahi chahiye", "6 saal ka size kya hai", "nahi", "bas itna hi", "ok", "shukriya"])("takes nothing: %j", (words) => {
      for (const offer of [alone, withPieces]) expect(take(offer, words)).toEqual({ pieces: [] });
    });

    it("on its own needs no age: a plain yes takes it", () => {
      for (const words of ["ye bhi kar dein", "haan ye bhi", "haan chahiye"]) expect(take(alone, words), words).toEqual({ pieces: [trouser], age: 6 });
      expect(take(alone, "haan")).toEqual({ pieces: [trouser], age: 6 });
      expect(take(alone, "ok")).toEqual({ pieces: [] });
      expect(take({ ...alone, asked: true }, "haan")).toEqual({ pieces: [trouser], age: 6 });
    });

    it("beside other pieces is one of several", () => {
      for (const words of ["haan", "ye bhi", "ye bhi kar dein", "yes please"]) expect(take(withPieces, words), words).toEqual({ pieces: [], which: true });
      expect(take(withPieces, "jeans 32 mein")).toEqual({ pieces: [jeans] });
      expect(take(withPieces, "doosri wali")).toEqual({ pieces: [shirt] });
      expect(take(withPieces, "check shirt bhi")).toEqual({ pieces: [shirt] });
    });
  });
});

describe("takenOf, in the words people write", () => {
  const two: Offer = { pieces: [jeans, shirt], asked: false };
  const sibling = { age: 6, piece: trouser };

  it.each(["pehle wala bhi add kar dein", "i'll take the jeans too", "neeli jeans bhi", "jeans bhi final", "jeans bhi sath bhej dein", "isi order mein jeans bhi", "ek jeans bhi", "jeans bhi lelunga", "jeans b"])("takes the jeans: %j", (words) => {
    expect(take(two, words)).toEqual({ pieces: [jeans] });
  });
  it.each(["I’ll take both", "dono L mein kar dein", "jeans shirt dono", "jeans 32 shirt L"])("takes both: %j", (words) => {
    expect(take(two, words)).toEqual({ pieces: [jeans, shirt] });
  });
  it.each(["6saal bhi", "chotay wale ke liye bhi", "doosre wale ke liye bhi", "۶ سال بھی"])("takes the same for the other child: %j", (words) => {
    for (const pieces of [[], [jeans, shirt]]) expect(take({ pieces, sibling, asked: false }, words)).toEqual({ pieces: [trouser], age: 6 });
  });

  it.each(["ji", "ok", "ok shukriya", "theek hai", "kar dein", "bilkul", "haan L mein", "L"])("takes %j for a yes to \"shall I add it?\" only", (words) => {
    expect(take({ pieces: [shirt], asked: true }, words)).toEqual({ pieces: [shirt] });
    expect(take({ pieces: [shirt], asked: false }, words).pieces).toEqual([]);
  });
  it.each(["shukriya", "ye bhi hai", "mera order", "👍"])("takes nothing for %j there", (words) => {
    expect(take({ pieces: [shirt], asked: true }, words)).toEqual({ pieces: [] });
  });
});

describe("onlyTakes", () => {
  it.each(["cargo pants bhi", "cargo pants bhi add kar dein", "mujhe cargo pants bhi chahiye", "cargo pants 32 bhi", "Cargo Pants"])("is nothing but the piece and a size: %j", (words) => {
    expect(onlyTakes(words, [pants])).toBe(true);
  });
  it.each(["cargo pants bhi hai", "cargo pants bhi milegi", "cargo pants mere paas hain", "cargo pants ka fabric kaisa", "cargo pants dikhao"])("says something else of it: %j", (words) => {
    expect(onlyTakes(words, [pants])).toBe(false);
  });
});

describe("a no to what was offered", () => {
  it.each([
    "nahi", "nahi bas", "nahi bhai", "nahi shukriya", "nahi chahiye", "nhi chaiye", "nahi yehi theek hai", "abhi nahi", "filhal nahi", "bas", "bas itna hi", "bas abhi itna hi", "bas yehi", "bas yehi chahiye", "filhal bas itna", "itna kafi hai", "kuch nahi bas", "aur kuch nahi", "aur kuch nahi chahiye",
    "no", "nope", "no thanks", "no thank you", "no that's it", "that's all thanks", "nothing else", "enough", "نہیں", "جی نہیں", "بس", "بس اتنا ہی", "نہیں شکریہ", "نہیں چاہیے", "اور کچھ نہیں",
  ])("that also closes the order: %j", (words) => {
    expect([saysEnough(words), turnsDown(words)]).toEqual([true, true]);
  });

  // Without an offer before it, this may be about the order itself.
  it.each(["rehne dein", "chor dein", "pasand nahi aayi", "nahi lena", "not interested", "i don't want it", "رہنے دیں"])("only after an offer: %j", (words) => {
    expect([saysEnough(words), turnsDown(words)]).toEqual([false, true]);
  });

  it.each([
    "order cancel kar dein", "cancel kar dein", "order nahi chahiye", "order rehne dein", "mera order nahi aya", "parcel nahi aya", "parcel abhi tak nahi mila", "abhi tak nahi aya", "nahi mila abhi tak", "abhi nahi bhejna", "nahi, kal bhej dein", "nahi 34 kar dein", "nahi L size mein chahiye", "size nahi pata",
    "payment nahi hui", "link nahi khul raha", "nahi ye bhi kar dein", "bas jaldi bhej dein", "bas kab aayega", "haan", "ok", "shukriya", "آرڈر کینسل کر دیں", "پارسل نہیں آیا",
  ])("is not %j", (words) => {
    expect([saysEnough(words), turnsDown(words)]).toEqual([false, false]);
  });
});

describe("a no with more to it", () => {
  it.each(["L nahi chahiye XL kar dein", "hoodie nahi chahiye ab", "jeans nahi chahiye shirt kar dein", "jeans nahi chahiye shirt", "ye nahi chahiye aur dikhao", "aur kuch nahi hai?", "agar pasand nahi aayi to?", "agar pasand nahi aayi to"])("wants something: %j", (words) => {
    expect(turnsDown(words, [jeans, shirt])).toBe(false);
  });
  it("may name what was on offer", () => {
    expect(turnsDown("jeans nahi chahiye", [jeans, shirt])).toBe(true);
    expect(turnsDown("blue jeans pasand nahi aayi", [jeans])).toBe(true);
    expect(turnsDown("jeans nahi chahiye", [shirt])).toBe(false);
  });
  it.each(["sirf yehi chahiye", "zaroorat nahi", "zarurat nahi hai", "no need", "ni chahiye", "that’s all", "نہیں چاہئے", "ضرورت نہیں"])("or is only another spelling: %j", (words) => {
    expect(turnsDown(words, [jeans])).toBe(true);
  });
});

describe("onlyThanks", () => {
  it.each(["ok", "theek hai", "acha ji", "ok shukriya", "shukria", "thanks", "thanks bhai", "thank u", "thank you so much", "jazakAllah khair", "ok 👍", "شکریہ", "بہت شکریہ", "ٹھیک ہے شکریہ", "جزاک اللہ"])("is %j", (words) => {
    expect(onlyThanks(words)).toBe(true);
  });
  it.each(["haan", "ok kar dein", "ok kab aayega", "thanks, delivery kab?", "shukriya, jeans bhi kar dein", "nahi", "👍"])("is not %j", (words) => {
    expect(onlyThanks(words)).toBe(false);
  });
});

describe("comesBackLater", () => {
  it.each([
    "soch ke batata hun", "soch kar bataungi", "soch k btati hun", "sochke batata hun", "sochta hun", "soch rahi hun", "sochne dein", "soch leta hun", "thora soch lun", "dekh ke batata hun",
    "ghar mein pooch kar batati hun", "wife se pooch kar batata hun", "poch kr btata hu", "ghar walon se mashwara kar ke batata hun", "pehle husband se pooch lun phir batati hun",
    "baad mein", "abhi nahi baad mein", "baad mein batata hun", "bad me bataunga", "baad mein order karunga", "baad mein le lunga", "baad mein dekhenge", "thori der mein batata hun", "thori der tak batati hun", "sham ko batata hun", "sham tak batati hun",
    "kal batati hun", "kal dekhta hun", "kal tak bata dunga", "parson bataungi", "phir batata hun", "sirf dekh raha hun",
    "let me think", "let me think about it", "i'll think about it", "i will let you know", "will let you know", "i'll get back to you", "let me ask my wife", "let me check with my husband", "will tell you later", "will decide later", "maybe later", "just looking", "just browsing",
    "سوچ کر بتاتا ہوں", "سوچ کے بتاؤں گی", "گھر میں پوچھ کے بتاتی ہوں", "بعد میں بتاتا ہوں", "بعد میں دیکھتے ہیں", "بعد میں لے لوں گا",
  ])("they come back by themselves: %j", (words) => {
    expect(comesBackLater(words)).toBe(true);
  });

  it.each([
    "kal bhej dein", "kal tak deliver kar dein", "kal tak bhej dena", "kal tak aa jaye ga", "mujhe kal chahiye", "kal order kiya tha", "sham ko deliver karna", "baad mein deliver karna", "baad mein dena", "baad mein paise dunga", "baad mein cancel kar dein", "baad mein exchange ho jaye ga",
    "order kar dein", "abhi order kar dein", "confirm order", "L size kar dein", "soch samajh kar order kiya hai", "hoodie dikhao", "haan", "ok",
    // Ours to find out.
    "check kar lein size", "check kar ke batayein", "dekh kar batayein stock hai", "pooch kar bata dein", "kal bata dein kab aayega", "kal bata dein kab aayega?", "phir kab aayega", "delivery kab tak hogi?", "soch ke batata hun, price kya hai?",
    "کل بھیج دیں", "کل تک پہنچا دیں", "چیک کر کے بتا دیں",
    // Too long to be only that.
    "baad mein batata hun lekin pehle mujhe hoodie ka fabric aur us ki length samjha dein",
  ])("wants something now: %j", (words) => {
    expect(comesBackLater(words)).toBe(false);
  });
});

describe("comesBackLater, in the words people write", () => {
  it.each(["check kar ke batata hun", "baad mein confirm karta hun", "kal confirm karungi", "nahi baad mein", "کل بتاتا ہوں", "سوچ کر بتا دوں گا"])("they come back: %j", (words) => {
    expect(comesBackLater(words)).toBe(true);
  });
  it.each(["just looking for a black hoodie", "soch ke batata hun price kya hai", "let me ask one thing", "kal confirm kar dein", "پوچھ کر بتا دیں", "کل بتا دیں"])("they want something now: %j", (words) => {
    expect(comesBackLater(words)).toBe(false);
  });
});

describe("mayOffer", () => {
  const row = (direction: StoredMessage["direction"], text: string): StoredMessage => ({ id: text, direction, source: direction === "inbound" ? "customer" : "agent", contentType: "text", text, mediaPath: null, occurredAt: "" });
  const they = (text: string) => row("inbound", text);
  const offers = LANGUAGES.map((language) => row("outbound", orderOffer({ language, items: [shirt], siteUrl: site })!.text));
  const [offer, again] = [offers[1]!, offers[0]!];

  it("offers twice at most, in whatever language", () => {
    expect(mayOffer([])).toBe(true);
    for (const one of offers) expect(mayOffer([they("L order kar dein"), one, they("ok")])).toBe(true);
    expect(mayOffer([offer, they("shirt bhi"), again])).toBe(false);
    // Our question which one is no new offer.
    expect(mayOffer([offer, they("haan"), row("outbound", whichOffered({ pieces: [shirt], asked: false }, "roman_ur")), they("haan")])).toBe(true);
  });

  it("never offers again after a no", () => {
    for (const no of ["nahi bas", "nahi chahiye", "bas itna hi", "no thanks", "نہیں شکریہ"]) expect(mayOffer([offer, they(no), they("ok")]), no).toBe(false);
    expect(mayOffer([offer, they("haan"), they("delivery kab tak hogi?"), they("rehne dein")])).toBe(false);
    // An offer for the other child alone is one, too.
    const alone = row("outbound", orderOffer({ language: "roman_ur", items: [], siblingAge: 6 })!.text);
    expect([mayOffer([alone]), mayOffer([alone, they("nahi")]), mayOffer([alone, they("ok"), offer])]).toEqual([true, false, false]);
    // Before the offer, or about the order: no answer to it.
    expect(mayOffer([they("nahi bas"), offer])).toBe(true);
    for (const other of ["parcel nahi aya", "order cancel kar dein", "nahi 34 kar dein"]) expect(mayOffer([offer, they(other)]), other).toBe(true);
  });
});

describe("askTheirSize", () => {
  const GUIDE = "M: chest 38-40 in, waist 32-34 in\nL: chest 41-43 in, waist 35-37 in";
  const lastOne = item("JN03", "Faded Jeans", "jeans", 2_500, [], { variants: [{ size: "32", normalizedSize: "32", stockQty: 1 }, { size: "34", normalizedSize: "34", stockQty: 0 }] });
  const ask = (pieces: CatalogItem[], language: Language) => askTheirSize(pieces.map((product) => ({ product, picker: sizePicker(product, GUIDE)! })), language);
  const ASKED: [string, CatalogItem[], Record<Language, string>][] = [
    [
      "the sizes in stock",
      [shirt],
      {
        en: "Good choice 👍 Which size of *Check Shirt (Grey)* would you like? M, L and XL are in stock.",
        roman_ur: "Achi choice 👍 *Check Shirt (Grey)* ka kaunsa size chahiye? M, L aur XL stock mein hain.",
        ur: "اچھی پسند 👍 *Check Shirt (Grey)* کا کون سا سائز چاہیے؟ M، L اور XL اسٹاک میں ہیں۔",
      },
    ],
    [
      "the one size that is left",
      [lastOne],
      {
        en: "Good choice 👍 Which size of *Faded Jeans* would you like? 32 is in stock.",
        roman_ur: "Achi choice 👍 *Faded Jeans* ka kaunsa size chahiye? 32 stock mein hai.",
        ur: "اچھی پسند 👍 *Faded Jeans* کا کون سا سائز چاہیے؟ 32 اسٹاک میں ہے۔",
      },
    ],
    [
      "the chest when no size is recorded",
      [hoodie],
      {
        en: "Good choice 👍 Which size of *Plain Fleece Hoodie* would you like? Not sure? Tell me the chest in inches.",
        roman_ur: "Achi choice 👍 *Plain Fleece Hoodie* ka kaunsa size chahiye? Pata na ho to chest inches mein bata dein.",
        ur: "اچھی پسند 👍 *Plain Fleece Hoodie* کا کون سا سائز چاہیے؟ معلوم نہ ہو تو سینہ انچ میں بتا دیں۔",
      },
    ],
    [
      "the waist when no size is recorded",
      [pants],
      {
        en: "Good choice 👍 Which size of *Cargo Pants* would you like? The waist in inches is fine too.",
        roman_ur: "Achi choice 👍 *Cargo Pants* ka kaunsa size chahiye? Waist inches mein bhi bata sakte hain.",
        ur: "اچھی پسند 👍 *Cargo Pants* کا کون سا سائز چاہیے؟ کمر انچ میں بھی بتا سکتے ہیں۔",
      },
    ],
    [
      "the child's age when no size is recorded",
      [sweater],
      {
        en: "Good choice 👍 Which size of *Kids Wool Sweater* would you like? The child's age is enough.",
        roman_ur: "Achi choice 👍 *Kids Wool Sweater* ka kaunsa size chahiye? Bachay ki age likh dein.",
        ur: "اچھی پسند 👍 *Kids Wool Sweater* کا کون سا سائز چاہیے؟ بچے کی عمر لکھ دیں۔",
      },
    ],
    [
      "the size of each of two",
      [jeans, hoodie],
      {
        en: "Which size would you like of each?\n• *Blue Denim Jeans*: 30, 32\n• *Plain Fleece Hoodie*",
        roman_ur: "In ka kaunsa size chahiye?\n• *Blue Denim Jeans*: 30, 32\n• *Plain Fleece Hoodie*",
        ur: "ان کا کون سا سائز چاہیے؟\n• *Blue Denim Jeans*: 30, 32\n• *Plain Fleece Hoodie*",
      },
    ],
  ];
  for (const [what, pieces, texts] of ASKED)
    it.each(LANGUAGES)(`asks for ${what} (%s)`, (language) => {
      const text = ask(pieces, language);
      expect(text).toBe(texts[language]);
      // Their answer is read as a size, not as one of the pieces.
      expect([asksSize([text]), asksWhich(text)]).toEqual([true, false]);
    });

  it.each(LANGUAGES)("knows this question of ours again, and takes no other message for it (%s)", (language) => {
    for (const [what, pieces] of ASKED) expect(asksTheirSize(ask(pieces, language)), what).toBe(true);
    const offer = { pieces: [jeans, shirt], asked: false };
    for (const other of [orderOffer({ language, items: [jeans, shirt], siblingAge: 6, siteUrl: site })!.text, whichOffered(offer, language), whichOffered({ ...offer, pieces: [shirt] }, language)]) expect(asksTheirSize(other), other).toBe(false);
  });
});
