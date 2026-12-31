import { describe, expect, it } from "vitest";
import { NO_DETAILS, type SavedLine } from "./order";
import { wantsSomething } from "./details";
import { agreement, asksIfDone, choosesCash, choosesTransfer, dropsPieces, isElsewhere, namesOneThing, onlyChange, readByRules, readWithAi, repeatsBesides, repeatsOrder, swapsSize, wantsMoneyBack, wantsNewAddress, wantsOtherSize, wishAfterwards, wondersIfCancelled } from "./read";
import { asksForAccounts } from "./words";

const line: SavedLine = { productId: "h1", size: "M", variant: "M", quantity: 1, name: "BDG Hoodie", sku: "BDG01", pricePkr: 2_500 };
const NOTHING = { name: "", phone: "", address: "", city: "", note: "", wants: "none", changes: [], rest: "" };

const answering = (json: object) => {
  const requests: string[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    requests.push(String(init.body));
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ ...NOTHING, ...json }) }] }, finishReason: "STOP" }] });
  }) as typeof fetch;
  return { requests, model: { apiKey: "k".repeat(30), models: ["reader"], fetchImpl } };
};
const read = (text: string, json: object) => readWithAi({ text, lines: [line], missing: ["name", "address", "city"], model: answering(json).model });

describe("agreement", () => {
  it("knows a plain yes, and how sure it is", () => {
    for (const text of ["confirm", "Confirm.", "ji confirm kar dein", "order confirm hai bhai", "yes please confirm my order", "conform", "final karo", "pakka", "کنفرم", "ok confirm 👍", "confirmed"]) expect(agreement(text), text).toEqual({ how: "confirm", rest: "" });
    for (const text of ["ok", "ji", "haan bhej dein", "theek hai", "yes", "👍", "ok cod", "ٹھیک ہے"]) expect(agreement(text), text).toEqual({ how: "yes", rest: "" });
  });

  it("leaves anything else to be read", () => {
    for (const text of ["nahi", "confirm nahi karna", "abhi confirm mat karna", "ok kal bataunga", "confirm kal karunga", "confirm?", "confirm hai?", "ok size L kar dein", "confirm, 2 piece", "confirm, address House 9 hai", "cancel", "cod", "send", "hoodie", "😂", ""]) expect(agreement(text), text).toBeNull();
  });

  it("keeps the question beside it", () => {
    expect(agreement("Confirm. Kab tak aayega?")).toEqual({ how: "confirm", rest: "Kab tak aayega?" });
    expect(agreement("salam, confirm")).toEqual({ how: "confirm", rest: "" });
    // "Ok" with a question says nothing for sure.
    expect(agreement("ok. kab tak aayega?")).toBeNull();
  });
});

describe("readByRules", () => {
  const wants = (text: string) => {
    const { wants, sure } = readByRules(text, []);
    return `${wants}${sure ? "!" : ""}`;
  };

  it("is sure of a plain cancel and a plain ok", () => {
    for (const text of ["cancel", "order cancel kar do", "please cancel my order", "rehne dein", "آرڈر کینسل کر دیں"]) expect(`${text}: ${wants(text)}`).toBe(`${text}: cancel!`);
    for (const text of ["ok", "theek hai", "ji shukriya 🙏", "ok abhi karta hoon", "ٹھیک ہے"]) expect(`${text}: ${wants(text)}`).toBe(`${text}: ok!`);
  });

  it("cancels it also when they say why, and never on a no to that", () => {
    for (const text of ["nahi rehne dein, cancel kar dein", "mera irada badal gaya, order cancel kar dein", "sorry order cancel kar dein ghar walon ne mana kar diya", "please cancel this order, I found another one"]) {
      expect(readByRules(text, []).wants, text).toBe("cancel");
    }
    for (const text of ["cancel mat karna", "don't cancel my order", "order cancel nahi karna", "order cancel ho sakta hai?", "agar order cancel karna ho to?", "sirf cap cancel kar dein, order nahi", "L cancel, M order kar dein", "cap cancel, hoodie order rahe"]) {
      expect(readByRules(text, []).wants, text).not.toBe("cancel");
    }
  });

  it("knows what is said about paying, when nobody else can read it", () => {
    for (const text of ["payment kar di hai", "paise bhej diye", "I have sent the payment", "paid", "transfer kar diya hai"]) expect(`${text}: ${wants(text)}`).toBe(`${text}: paid`);
    for (const text of ["account number dobara bhej dein", "kahan bhejun?", "how do I pay?", "easypaisa number kya hai"]) expect(`${text}: ${wants(text)}`).toBe(`${text}: accounts_again`);
    for (const text of ["cod nahi ho sakta?", "parcel milne par paise dunga"]) expect(`${text}: ${wants(text)}`).toBe(`${text}: cash_on_delivery`);
    // Plain enough without the AI.
    for (const text of ["COD", "cash on delivery chahiye", "ok cod kar dein"]) expect(`${text}: ${wants(text)}`).toBe(`${text}: cash_on_delivery!`);
  });

  it("keeps an order that isn't to be cancelled, or that they fear was", () => {
    for (const text of ["mera order cancel to nahi hua?", "mera order cancel to nahi hua", "cancel mat karna", "order cancel mat karna payment kal karunga", "don't cancel my order please", "is my order cancelled?", "kya mera order cancel ho gaya hai?", "آرڈر کینسل مت کریں"]) {
      expect(`${text}: ${wants(text)}`).toBe(`${text}: keep!`);
    }
    for (const text of ["order cancel mat karna, address change karna hai", "cancel mat karna, delivery kab tak hogi?", "payment nahi ho rahi, order cancel to nahi hoga"]) {
      expect(readByRules(text, []), text).toMatchObject({ wants: "keep", rest: text, sure: false });
    }
  });

  it("is fine with those who pay or write later", () => {
    for (const text of [
      "kal bata dunga", "inshallah kal payment kar dunga", "abhi paise nahi hain, salary par karunga", "thora time dein", "wait karein", "bhai ek ghanta ruk jayen", "2 din baad payment karunga", "address baad mein bhejta hun", "soch kar batata hun",
      "I'll pay tomorrow", "give me some time", "chest rehne dein", "chest ka pata nahi", "کل ادائیگی کر دوں گا",
    ]) expect(`${text}: ${wants(text)}`).toBe(`${text}: ok!`);
    for (const text of ["kal bhej dein", "kal tak?", "2 din mein chahiye", "naam address", "time kitna lagega"]) expect(`${text}: ${wants(text)}`).toBe(`${text}: none`);
  });

  it("takes a no to cash on delivery for what it is", () => {
    for (const text of ["COD nahi, main transfer kar dunga", "cash on delivery nahi chahiye, online kar dunga", "cod nahi chahiye"]) {
      expect(`${text}: ${wants(text)}`).toBe(`${text}: ok`);
      expect([choosesTransfer(text), choosesCash(text)], text).toEqual([true, false]);
    }
    for (const text of ["COD nahi hai?", "COD nahi karte?", "advance 500 bhej dun baqi cash on delivery?"]) expect(`${text}: ${wants(text)}`).toBe(`${text}: cash_on_delivery`);
  });

  it("doesn't cancel an order when a size or something else isn't wanted", () => {
    for (const text of ["M nahi chahiye L kar dein", "blue wali nahi chahiye", "cancel policy kya hai?"]) expect(readByRules(text, []).wants).not.toBe("cancel");
  });

  it("leaves a question to whoever answers questions", () => {
    expect(readByRules("delivery kitne din mein hogi?", ["name"])).toMatchObject({ told: {}, wants: "none", rest: "delivery kitne din mein hogi?", sure: false });
    expect(readByRules("Name: Ali Raza\nAddress: House 5, Street 2, Lahore", ["name"])).toMatchObject({ told: { name: "Ali Raza" }, rest: "", sure: true });
  });
});

describe("wantsSomething", () => {
  it("tells an address from a message that wants more than to give one", () => {
    for (const text of ["Ali Raza, House 5, Street 2, Gulberg, Lahore", "Fatima, Flat 3B, Block 7, Clifton, Karachi, 0300 1234567"]) expect(wantsSomething(text), text).toBe(false);
    for (const text of ["Ali, Gulberg Lahore, L size", "House 5 Lahore, delivery kab hogi", "Ali, Lahore, hoodie bhej dein", "yahan order karna hai: House 5, Lahore"]) expect(wantsSomething(text), text).toBe(true);
  });
});

describe("onlyChange", () => {
  it("knows a size or a number that is all of the message", () => {
    expect(onlyChange("L kar dein", "letter")).toEqual({ piece: 1, size: "L", remove: false });
    expect(onlyChange("mujhe medium size chahiye", "letter")).toEqual({ piece: 1, size: "M", remove: false });
    expect(onlyChange("2xl", "letter")).toEqual({ piece: 1, size: "XXL", remove: false });
    expect(onlyChange("34 kar dein", "waist")).toEqual({ piece: 1, size: "34", remove: false });
    expect(onlyChange("2 piece bhej dein", "letter")).toEqual({ piece: 1, quantity: 2, remove: false });
  });

  it("knows one more of it, and numbers in words", () => {
    expect(onlyChange("aik aur L order kar dein", "letter")).toEqual({ piece: 1, size: "L", quantity: 1, remove: false, extra: true });
    for (const text of ["aik aur kar dein", "ek piece aur", "one more please", "another one"]) expect(onlyChange(text, "letter"), text).toEqual({ piece: 1, quantity: 1, remove: false, extra: true });
    expect(onlyChange("do aur bhej dein", "letter")).toEqual({ piece: 1, quantity: 2, remove: false, extra: true });
    expect(onlyChange("do kar dein", "letter")).toEqual({ piece: 1, quantity: 2, remove: false });
    for (const text of ["kar do", "size kar do", "bhej do", "aik aur order karna hai", "aik aur dikhao"]) expect(onlyChange(text, "letter"), text).toBeNull();
    expect(onlyChange("teen kar dein", "age")).toBeNull();
  });

  it("leaves anything else to be read", () => {
    for (const text of ["L hai?", "L nahi chahiye", "M ya L", "it's ok", "2", "L kar dein aur jeans bhi", "42 kar dein"]) expect(onlyChange(text, "letter"), text).toBeNull();
    expect(onlyChange("L", "waist")).toBeNull();
    expect(onlyChange("8", "age")).toBeNull();
  });
});

describe("swapsSize", () => {
  it("knows which size takes the place of which", () => {
    for (const text of [
      "M ki jagah L kar dein", "size M ki jagah L bhej dein", "M ke bajaye L", "M ki jagah L mil sakta hai?", "sorry M nahi L kar dein", "mujhe M nahi L chahiye tha", "nahi M nahi L", "M to nahi, L bhej dein",
      "L kar dein M ki jagah", "L chahiye M nahi", "L instead of M", "can I get L instead of M?", "instead of M send L", "not M, L please", "L not M", "change M to L please", "size ko M se L kar dein", "M ko L kar dein", "medium ki jagah large karwa dein", "M کی جگہ L کر دیں",
    ]) expect(swapsSize(text), text).toEqual({ from: "M", to: "L" });
    expect(swapsSize("32 ki jagah 34 kar dein")).toEqual({ from: "32", to: "34" });
    expect(swapsSize("2xl ki jagah xl")).toEqual({ from: "XXL", to: "XL" });
  });

  it("leaves anything else to be read", () => {
    for (const text of [
      "L kar dein", "M ya L", "M L", "M aur L", "M nahi hai to L bhej dein", "M nahi L nahi", "M nahi L hai?", "agar M na ho to L", "M ki jagah L kar dein aur address House 7", "M ki jagah 2 L", "bdg ki jagah zara", "house 15 nahi 17", "it's not M", "M se L tak kya hai?",
    ]) expect(swapsSize(text), text).toBeNull();
  });
});

describe("wantsOtherSize", () => {
  it("knows who hasn't said which", () => {
    for (const text of ["size change karna hai", "size change ho sakta hai?", "mujhe size badalna hai", "size galat likh diya", "size barha dein", "ek size bara bhej dein", "bara size kar dein", "a bigger size please", "سائز تبدیل کرنا ہے"]) expect(wantsOtherSize(text), text).toBe(true);
    for (const text of ["size M kar dein", "agar size theek na aya to change ho sakta hai?", "size change karna hai aur address bhi", "size chart bhej dein", "size bara hai?", "bara bhai ke liye"]) expect(wantsOtherSize(text), text).toBe(false);
  });
});

describe("dropsPieces", () => {
  const piece = (name: string, category: string) => ({ name, category, aliases: [], styleTags: [], color: null });
  const [bdg, zara, cap] = [piece("BDG Hoodie", "hoodie"), piece("Zara Hoodie", "hoodie"), piece("NY Cap", "cap")];

  it("tells which piece of an order they don't want", () => {
    for (const [text, wanted] of [["cap nahi chahiye", [2]], ["hoodie nikal dein", [1]], ["bdg hoodie rehne dein", [1]], ["cap aur hoodie dono nahi chahiye", [1, 2]], ["caps remove kar dein", [2]]] as const) expect(dropsPieces(text, [bdg, cap]), text).toEqual(wanted);
    expect(dropsPieces("zara wali nahi chahiye", [bdg, zara])).toEqual([2]);
  });

  it("isn't sure of anything else", () => {
    for (const text of ["cap nahi chahiye hoodie rakh lein", "jeans nahi chahiye", "nahi chahiye", "cap nahi chahiye?", "cap cancel mat karna", "cap nahi chahiye, aur delivery kab hogi"]) expect(dropsPieces(text, [bdg, cap]), text).toEqual([]);
    expect(dropsPieces("hoodie nahi chahiye", [bdg, zara])).toEqual([]);
  });
});

describe("the order they placed, once more", () => {
  const bdg = { name: "BDG Hoodie", category: "hoodie", aliases: [], styleTags: [], color: "black" };
  const order = { number: 1001, cod: false, details: NO_DETAILS, lines: [{ ...line, size: "L", variant: "L" }] };
  const asks = (text: string) => repeatsOrder(text, order, [bdg])?.asks ?? null;

  it("isn't another one, however they word it", () => {
    for (const text of [
      "order confirm kar dein", "mera order confirm kar dein", "ye jaldi bhijwa dein", "bdg hoodie jaldi bhijwa dein", "black hoodie bhej dein", "L size wali hi bhijwa dein", "ok done kar dein", "ye order pack kar dein",
      "please confirm my order", "theek hai bhej dein", "hoodie L size confirm hai na?", "order kar diya hai", "kal order kiya tha", "order #1001 confirm karein", "1 piece bhej dein", "آرڈر کنفرم کر دیں", "جلدی بھجوا دیں",
    ]) expect(asks(text), text).toBe("nothing");
  });

  it("has something new for the team: a day, or another size, number or colour", () => {
    for (const text of ["kal tak bhijwa dein", "2 din mein bhijwa dein", "please send it tomorrow", "کل تک بھیج دیں"]) expect(asks(text), text).toBe("news");
    for (const text of ["M size bhej dein", "order confirm kar dein XL mein", "2 piece bhej dein", "red hoodie bhej dein", "M kal tak bhej dein"]) expect(asks(text), text).toBe("change");
  });

  it("is something else with any other word in it", () => {
    for (const text of [
      "bdg hoodie L hai?", "jeans bhej dein", "zara hoodie order kar dein", "aik aur order kar dein", "M bhi order kar dein", "naya order kar dein", "order karna hai", "order kab tak aye ga?", "order cancel kar dein", "pic bhej dein",
      "account number bhej dein", "tracking id bhej dein", "same order dobara kar dein", "order ka address House 7 kar dein", "ok",
    ]) expect(asks(text), text).toBeNull();
  });

  it("gives back what they ask with it, and leaves the team what they only tell", () => {
    const besides = (text: string) => {
      const again = repeatsBesides(text, order, [bdg]);
      return again && [again.asks, again.rest];
    };
    expect(besides("order confirm kar dein, delivery kab tak hogi?")).toEqual(["nothing", "delivery kab tak hogi?"]);
    expect(besides("order confirm kar dein, black jeans bhi dikha dein")).toEqual(["nothing", "black jeans bhi dikha dein"]);
    expect(besides("kal tak bhijwa dein, delivery charges kitne hain?")).toEqual(["news", "delivery charges kitne hain?"]);
    for (const text of ["jaldi bhijwa dein, meri behan ki shadi hai", "hoodie pasand ayi, jaldi bhijwa dein"]) expect(besides(text), text).toEqual(["news", ""]);
    for (const text of ["jaldi bhijwa dein, Allah hafiz", "order confirm kar dein, payment kal kar dun ga"]) expect(besides(text), text).toEqual(["nothing", ""]);
    // "Jaldi" is about the jeans here, and the order is only named there.
    for (const text of ["black jeans order kar dein, jaldi bhijwa dein", "mera order, kab aye ga?"]) expect(besides(text), text).toBeNull();
  });

  it("knows who wonders whether it was cancelled", () => {
    for (const text of ["order cancel hua ya nahi?", "mera order cancel to nahi hua?", "is my order cancelled?", "آرڈر کینسل تو نہیں ہوا؟"]) expect(wondersIfCancelled(text), text).toBe(true);
    for (const text of ["cancel mat karna", "order cancel kar dein", "don't cancel it"]) expect(wondersIfCancelled(text), text).toBe(false);
    for (const text of ["parcel dispatch ho gaya?", "order bhej diya kya?", "has my order shipped?", "آرڈر بھیج دیا؟"]) expect(asksIfDone(text), text).toBe(true);
    for (const text of ["jaldi bhijwa dein", "order confirm kar dein", "kal tak bhijwa dein"]) expect(asksIfDone(text), text).toBe(false);
  });
});

describe("namesOneThing", () => {
  it("tells one thing about an order from all of it", () => {
    for (const text of ["gift wrap nahi chahiye", "M wala cancel kar dein", "screenshot nahi bhejna"]) expect(namesOneThing(text, false), text).toBe(true);
    for (const text of ["cancel", "nahi chahiye", "hoodie cancel kar dein", "cancel kar dein paise nahi hain"]) expect(namesOneThing(text, false), text).toBe(false);
    expect(namesOneThing("hoodie cancel kar dein", true)).toBe(true);
  });
});

describe("isElsewhere", () => {
  it("knows a greeting, a question and a search", () => {
    for (const text of ["Salam bhai", "hi", "kab tak pohanchega?", "koi aur hoodie dikhao", "black jeans", "exchange hota hai kya, ya nahi?"]) expect(isElsewhere(text, []), text).toBe(true);
  });

  it("lets everything be read that may be about the order", () => {
    for (const text of ["order cancel ho sakta hai?", "L mein mil jayega?", "ye hoodie nikal dein", "shaam ko bhejna", "account number kya hai?", "2 hoodies kar dein", "kitne paise bhejne hain?", "ye shirt bhi add kar dein"]) {
      expect(isElsewhere(text, []), text).toBe(false);
    }
    expect(isElsewhere("Ali Raza, delivery kab hogi?", ["name"])).toBe(false);
  });
});

describe("choosesTransfer", () => {
  it("knows who would rather pay now", () => {
    for (const text of ["ok I will pay online then", "main online pay kar dun ga", "bank transfer kar deta hun", "easypaisa se bhej dun?", "pehle payment kar deta hun"]) expect(choosesTransfer(text), text).toBe(true);
    for (const text of ["online payment nahi, cash on delivery", "delivery kab hogi", "online dekha tha", "account nahi hai"]) expect(choosesTransfer(text), text).toBe(false);
  });
});

describe("wantsNewAddress", () => {
  it("tells a wish to change it from the change itself", () => {
    for (const text of ["address change karna hai", "address galat hai", "naya address dena hai", "can I change my address?"]) expect(wantsNewAddress(text), text).toBe(true);
    for (const text of ["address House 7 hai", "mera address wohi hai", "Address: House 5, Street 2"]) expect(wantsNewAddress(text), text).toBe(false);
  });
});

describe("wishAfterwards", () => {
  const wants = (text: string, free = true) => wishAfterwards(text, "letter", free)?.wants;
  it("knows what they want done to an order that is with the team", () => {
    for (const text of ["order cancel kar dein", "cancel", "mera order cancel kar do please", "آرڈر کینسل کر دیں"]) expect(wants(text), text).toBe("cancel");
    for (const text of [
      "address House 7 kar dein", "mere order ka address House 7 kar dein", "can I change my address?", "House 9 Street 4 Johar Town Lahore", "phone number 0300 7654321 likh lein",
      "size M kar dein", "M kar dein", "2 piece kar dein", "L ki jagah M kar dein", "L nahi M kar dein", "L ko M kar dein", "size barha dein", "ek size chota bhej dein", "mujhe bara chahiye", "size galat likh diya", "size change ho sakta hai?", "can I get M instead of L?", "bdg ki jagah zara hoodie bhej dein", "سائز M کر دیں",
    ]) expect(wants(text), text).toBe("change");
  });

  it("knows who wants their money back, with a cancel or without", () => {
    for (const text of ["paise wapas kar dein", "paise kab wapas milenge?", "paise abhi tak wapas nahi mile", "refund chahiye", "I want my money back", "payment wapas kar dein", "پیسے واپس کر دیں"]) {
      expect(wants(text), text).toBe("refund");
      expect(wants(text, false), text).toBe("refund");
    }
    for (const text of ["order cancel kar dein, paise kab wapas milenge?", "order nahi chahiye, paise wapas kar dein", "cancel my order and refund me"]) {
      expect(wants(text), text).toBe("cancel");
      expect(wantsMoneyBack(text), text).toBe(true);
    }
    // The shop's policy, and other things that go or come back.
    for (const text of ["refund policy kya hai?", "refund hota hai?", "agar pasand na aye to paise wapas milenge?", "refund nahi chahiye bas jaldi bhej dein", "payment screenshot wapas bhej raha hun", "paise bhej diye hain", "exchange karna hai", "back print wali shirt hai?"]) {
      expect(wants(text), text).toBeUndefined();
    }
  });

  it("leaves everything else alone", () => {
    for (const text of [
      "ok", "M", "2", "nahi chahiye", "rehne dein", "kab tak ayega?", "exchange policy kya hai?", "agar size fit na aye to change ho jayega?", "aik cap bhi chahiye", "bdg hoodie M bhi order kar dein, House 9 Street 4 Johar Town", "iski jagah dusri dikhao",
    ]) expect(wants(text), text).toBeUndefined();
    // Bigger or smaller, but not the piece.
    for (const text of ["pic bari bhej dein", "picture bari kar ke bhej dein", "discount bara do", "price chota kar dein", "38 to 40", "10 se 12 bhej dein"]) expect(wants(text), text).toBeUndefined();
    expect(wishAfterwards("32 nahi 34 bhej dein", "waist", true)?.wants).toBe("change");
    // Another piece was just shown.
    for (const text of ["M kar dein", "size bara kar dein", "L nahi M kar dein", "2 kar dein", "L ki jagah M hai?", "House 9 Street 4 Johar Town Lahore", "iski jagah koi aur"]) expect(wants(text, false), text).toBeUndefined();
    for (const text of ["cancel", "address House 7 kar dein"]) expect(wants(text, false), text).toBeDefined();
  });
});

describe("asksForAccounts", () => {
  it("knows the ways to ask where and how much to pay", () => {
    for (const text of ["send me the account", "give me your account number", "account", "Account number", "payment kaise karni hai", "kitne paise bhejne hain?", "how much should I send", "total kitna hai", "اکاؤنٹ"]) expect(asksForAccounts(text), text).toBe(true);
    for (const text of ["delivery kab hogi", "ok", "hoodie ki price kya hai"]) expect(asksForAccounts(text), text).toBe(false);
  });
});

describe("readWithAi", () => {
  it("sorts a message into details, changes and the rest", async () => {
    const text = "Ali Raza house 5 street 2 gulberg lhr 0300 1234567 aur L kar dein, kitne din mein ayega?";
    const reading = await read(text, {
      name: "Ali Raza", phone: "0300 1234567", address: "house 5 street 2 gulberg lhr", city: "Lahore",
      changes: [{ piece: 1, size: "L", quantity: 0, remove: false }], rest: "kitne din mein ayega?",
    });
    expect(reading).toEqual({
      told: { name: "Ali Raza", phone: "923001234567", address: "house 5 street 2 gulberg lhr", city: "Lahore" },
      wants: "none", changes: [{ piece: 1, size: "L", remove: false }], rest: "kitne din mein ayega?",
    });
  });

  it("takes nothing the customer didn't write", async () => {
    const reading = await read("Ali, gulberg lahore", { name: "Ali Raza", phone: "0300 1234567", address: "House 5, Gulberg, Lahore", city: "Lahore", note: "call before delivery" });
    expect(reading.told).toEqual({ city: "Lahore" });
  });

  it("gives back the whole message when what is left of it isn't in their words", async () => {
    const text = "Ali Raza, or kitne din lagen ge";
    expect((await read(text, { name: "Ali Raza", rest: "How many days will it take?" })).rest).toBe(text);
  });

  it("ignores a change to a piece that isn't in the order, or that changes nothing", async () => {
    const reading = await read("L kar dein", { changes: [{ piece: 2, size: "L", quantity: 0, remove: false }, { piece: 1, size: "", quantity: 0, remove: false }, { piece: 1, size: "XL", quantity: 0, remove: false }] });
    expect(reading.changes).toEqual([]);
  });

  it("tells the model the pieces and what we asked for", async () => {
    const { requests, model } = answering({});
    await readWithAi({ text: "ok", lines: [line], missing: [], model });
    expect(requests[0]).toContain("1. BDG Hoodie, size M, quantity 1");
    expect(requests[0]).toContain("a screenshot of it");
  });
});
