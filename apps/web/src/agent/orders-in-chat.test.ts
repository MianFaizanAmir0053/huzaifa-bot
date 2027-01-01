import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryOrderStore } from "../orders/test-store";
import type { ShopSettings } from "../shop/settings";
import { productOrderText } from "../storefront/chat";
import { bot, card, chat, hoodie, item, jeans, kidsTee, PICTURE, plainHoodie, reply, said as wrote, turn, type Said } from "./test-chat";

// Whole chats in which the bot takes the order itself, up to the payment screenshot. What the desk does with one message
// is tested in orders/desk.test.ts.

const cap = item("66666666-6666-4666-8666-666666666666", "NY Cap", "cap", ["Free size"]);
const shoes = item("77777777-7777-4777-8777-777777777777", "Runner Shoes", "shoes", ["41", "42", "43"]);
const polo = item("88888888-8888-4888-8888-888888888888", "Boss Polo", "polo", ["Ask us"]);
const catalog = [hoodie, jeans, plainHoodie, kidsTee, cap, shoes, polo];
const ACCOUNT = "0000-TEST-0000";
const SITE = "https://shop.example";
const shop: Partial<ShopSettings> = { takesOrders: true, paymentAccounts: `Test Bank\nAccount: ${ACCOUNT}`, deliveryFeePkr: 250 };
const DETAILS = "Ali Raza, House 5, Street 2, Gulberg, Lahore, 0300 1234567";

const json = (fields: object) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(fields) }] }, finishReason: "STOP" }] });
// What the small model reads in a message, and in a picture.
const reads = (fields: object) => json({ name: "", phone: "", address: "", city: "", note: "", wants: "none", changes: [], rest: "", ...fields });
const theirs = { name: "Ali Raza", phone: "0300 1234567", address: "House 5, Street 2, Gulberg, Lahore", city: "Lahore" };
const proof = (fields: object = {}) => json({ is_payment: true, amount: 2_750, reference: "TID123", paid_to: "Shop", paid_at: "9:00 PM", state: "completed", ...fields });
const hands = (reason: string, ...messages: string[]) => reply({ messages: messages.length ? messages : ["Ji zaroor 😊"], handoff: { requested: true, reason } });
const fromSite = (product: typeof hoodie, size: string | null, chest?: number) =>
  productOrderText({ ...product, href: `/product/${product.sku}` }, size === null ? null : { label: size, value: size }, SITE, chest);

let orders: MemoryOrderStore;
beforeEach(() => {
  orders = new MemoryOrderStore(catalog);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
const talk = (messages: readonly Said[], siteUrl?: string, settings: Partial<ShopSettings> = {}) => chat(messages, catalog, siteUrl, { orders, shop: { ...shop, ...settings } });
const last = async (messages: readonly Said[], siteUrl?: string, settings?: Partial<ShopSettings>) => (await talk(messages, siteUrl, settings)).at(-1)!;
const kept = () => orders.orders.map(({ status, lines }) => `${status}: ${lines.map(({ name, size, quantity }) => [name, size, quantity > 1 && `× ${quantity}`].filter(Boolean).join(" ")).join(", ")}`);

describe("what the model reads of a chat with an order", () => {
  const SECRETS = ["House 5", "House 9", "Gulberg", "Johar", "1234567", ACCOUNT, "0123-0456789-01"];
  const says = () => reply({ messages: ["Ji team bata degi."] });
  it.each<[string, Said[], number]>([
    ["their details once more", ["bdg hoodie L order kar dein", DETAILS, { text: DETAILS, answers: [] }], 0],
    ["another address, and then a question", ["bdg hoodie L order kar dein", DETAILS, "House 9 Street 4 Johar Town Lahore", { text: "exchange ho sakta hai?", answers: [says(), says()] }], 1],
    ["an address before any order", ["bdg hoodie hai?", "House 9 Street 4 Johar Town Lahore bhejna hai", { text: "exchange ho sakta hai?", answers: [says(), says()] }], 1],
    ["an account the owner typed", ["bdg hoodie L order kar dein", DETAILS, { owner: "Account: Meezan Bank 0123-0456789-01" }, { text: "exchange ho sakta hai?", answers: [says(), says()] }], 1],
  ])("has neither an address nor an account in it: %s", async (_what, messages, calls) => {
    const { said, bodies } = await last(messages);
    expect(said).not.toBe("");
    expect(bodies.length).toBeGreaterThanOrEqual(calls);
    for (const secret of SECRETS) expect(bodies.join("\n")).not.toContain(secret);
  });

  it("tells them what the order waits for when they send the same details again", async () => {
    const { said, alert } = await last(["bdg hoodie L order kar dein", DETAILS, DETAILS]);
    expect(said).toContain("payment karke screenshot yahan bhej dein");
    expect(alert).toBe("");
    orders = new MemoryOrderStore(catalog);
    const placed = await last(["bdg hoodie L order kar dein, cash on delivery", DETAILS, DETAILS]);
    expect(placed.said).toContain("Cash on delivery ke liye team aap ka order #1001");
    expect(placed.alert).toBe("");
  });
});

describe("cash on delivery that the shop offers", () => {
  const cash: Partial<ShopSettings> = { cashOnDelivery: true, codUpToPkr: 10_000 };

  it("goes from the order to their yes, and only then to the team", async () => {
    const turns = await talk(["bdg hoodie L order kar dein, cash on delivery", DETAILS, "confirm"], undefined, cash);
    expect(turns[0]!.said).toContain("paise parcel milne par courier ko dene honge");
    expect(turns[1]!.said).toContain('"confirm" likh dein');
    expect(turns[1]!.said).not.toContain(ACCOUNT);
    expect(turns[2]!.said).toContain("Order #1001 team ke paas hai ✅");
    expect(turns[2]!.alert).toContain("confirmed by the customer, cash on delivery");
    expect(kept()).toEqual(["placed: BDG Hoodie L"]);
  });

  it("still asks after a question in between, and takes no ok for it", async () => {
    const turns = await talk(["bdg hoodie L order kar dein, cash on delivery", DETAILS, "COD hai?", "ok", "confirm"], undefined, cash);
    expect(kept()).toEqual(["placed: BDG Hoodie L"]);
    expect(turns.slice(0, 3).map(({ alert }) => alert).join()).not.toContain("confirmed by the customer");
  });

  it("answers whether there is any, without the AI", async () => {
    const { said, alert } = await last(["cash on delivery hai?"], undefined, cash);
    expect(said).toContain("cash on delivery ho sakti hai, Rs 10,000 tak ke order par");
    expect(alert).toBe("");
  });
});

describe("the language of the reply", () => {
  it("stays theirs when they paste what their bank wrote", async () => {
    const { said } = await last(["bdg hoodie L order kar dein", DETAILS, "Dear customer, Rs 2,750 has been transferred to TEST SHOP via IBFT. Ref 123456789."]);
    expect(said).toContain("Payment ki details mil gayi hain");
  });
});

describe("more pieces than the bot takes", () => {
  it("is for the team, never an order for one", async () => {
    for (const text of ["mujhe 20 bdg hoodies chahiye L size order karni hain", "order 12 bdg hoodies L"]) {
      expect((await last([text])).alert, text).toContain(text);
      expect(kept(), text).toEqual([]);
    }
  });
});

describe("a question about an order the team has written about", () => {
  const sent = ["bdg hoodie L order kar dein", DETAILS, { text: "", ...PICTURE }, { owner: "Parcel dispatch ho gaya hai, TCS tracking ID 77012345678" }] as const;
  const asks = "parcel dispatch ho gaya?";
  it("is the model's, which reads what the team wrote", async () => {
    const { said, bodies, alert } = await last([...sent, { text: asks, answers: [reply({ messages: ["Ji, dispatch ho gaya hai. TCS tracking ID: 77012345678"] })] }]);
    expect(bodies.join()).toContain("77012345678");
    expect(said).toBe("Ji, dispatch ho gaya hai. TCS tracking ID: 77012345678");
    expect(alert).toBe("");
  });
  it("goes to the team without the model", async () => {
    const { said, alert } = await last([...sent, asks]);
    expect(said).not.toContain("samjha nahi");
    expect(alert).toContain(asks);
  });
});

describe("a question about an order the team has marked in the admin", () => {
  const paid = async (status: "confirmed" | "shipped", tracking: string | null, asks: Said) => {
    await talk(["bdg hoodie L order kar dein", DETAILS, { text: "", ...PICTURE }]);
    orders.move("order-1001", status, tracking);
    return last([asks]);
  };
  it("is answered from it without the model", async () => {
    const sent = await paid("shipped", "TCS 77012345678", "mera order kahan hai?");
    expect(sent.said).toContain("Aap ka order #1001 dispatch ho gaya hai 🚚\nCourier aur tracking ID: TCS 77012345678");
    expect(sent.alert).toBe("");
    orders = new MemoryOrderStore(catalog);
    const known = await paid("confirmed", null, "payment mil gayi?");
    expect(known.said).toContain("Aap ke order #1001 ki payment mil gayi hai");
    expect(known.alert).toBe("");
  });
  it("is the model's to put in words: that it is confirmed is true now", async () => {
    const answers = [reply({ messages: ["Ji, aap ka order #1001 confirm ho gaya hai aur dispatch bhi. TCS 77012345678"] })];
    const { said, bodies } = await paid("shipped", "TCS 77012345678", { text: "bhai order ka kya bana?", answers });
    expect(bodies[0]).toContain("naming it as #1001");
    expect(bodies[0]).toContain("courier and tracking ID: TCS 77012345678");
    expect(said).toBe("Ji, aap ka order #1001 confirm ho gaya hai aur dispatch bhi. TCS 77012345678");
  });
});

describe("the link to order a piece", () => {
  const answered = () => [reply({ messages: ["Team jald bata degi."] })];
  const paid: Said[] = ["bdg hoodie hai?", "L order kar dein", DETAILS, "payment kar di hai, TID 1234567890"];
  const onDelivery: Said[] = ["bdg hoodie hai?", "L order kar dein, cash on delivery", DETAILS];

  it("never follows words about the order they have placed, with the AI or without", async () => {
    for (const before of [paid, onDelivery]) {
      for (const text of ["mera order kahan hai?", "order ka kya bana?", "L size wala parcel kab aayega?", "میرا آرڈر کہاں ہے؟"]) {
        for (const answers of [answered(), undefined]) {
          orders = new MemoryOrderStore(catalog);
          const { said } = await last([...before, { text, answers }], SITE);
          expect(said, text).not.toBe("");
          expect(said, text).not.toContain(`${SITE}/product/`);
        }
      }
    }
  });

  it("never follows them where the team takes the orders, but does a wish", async () => {
    const history = [wrote("bdg hoodie hai?"), card(hoodie), wrote("L order kar dein"), bot("Ji zaroor! Team isi chat mein aap se order confirm karegi.")];
    const asks = async (text: string, request?: string) => (await turn(text, [...history], answered(), true, catalog, SITE, undefined, request, { activeProductId: hoodie.id })).said;
    const request = "Wants to order: BDG Hoodie, size L";
    for (const text of ["mera order kahan hai?", "order confirm ho gaya?", "order cancel kar dein", "payment kar di hai L size ki"]) {
      expect(await asks(text), text).toBe("Team jald bata degi.");
      expect(await asks(text, request), text).not.toContain(SITE);
    }
    expect(await asks("size change karna hai, M bhej dein", request)).not.toContain(SITE);
    expect(await asks("order karun to kab tak milega?")).toContain(`${SITE}/product/11111`);
    // An order with its size is with the team at once.
    expect(await asks("M order karna hai")).toMatch(/^Aap ki order request mil gayi 👍\n\n\*BDG Hoodie\* \(11111\)\nSize: M\b/);
  });

  it("still comes with a question about the piece itself", async () => {
    expect((await last([...paid, { text: "M size hai?", answers: answered() }], SITE)).said).toContain(`${SITE}/product/11111?size=M`);
  });
});

describe("the last piece of a kind", () => {
  const one = catalog.map((product) => ({ ...product, variants: product.variants.map((variant) => ({ ...variant, stockQty: 1 })) }));
  const chatOf = async (messages: readonly Said[]) => (await chat(messages, one, undefined, { orders, shop })).at(-1)!;
  const buys: Said[] = ["bdg hoodie L order kar dein", DETAILS, { text: "", ...PICTURE }];

  it("stays theirs in the talk about it, and is gone for everybody else", async () => {
    for (const again of ["ok order confirm kar dein", "bdg hoodie jaldi bhijwa dein", "mera order kab tak ayega?"]) {
      orders = new MemoryOrderStore(one);
      const { said } = await chatOf([...buys, again]);
      expect(said, again).toContain("#1001");
      expect(said, again).not.toMatch(/sold out|khatam|available nahi/i);
    }
    const theirs = orders;
    orders = new MemoryOrderStore(one);
    orders.others = theirs.orders;
    const second = await chatOf(["bdg hoodie L order kar dein"]);
    expect(second.said).not.toContain("*BDG Hoodie* (11111), size L");
    expect(orders.orders).toEqual([]);
  });
});

describe("a payment only the model saw in their picture", () => {
  it("reaches the team, also when the model calls nobody", async () => {
    const busy = () => new Response("busy", { status: 503 });
    const paid = await last(["bdg hoodie hai?", { text: "", ...PICTURE, answers: [reply({ messages: ["Shukriya! Ye payment ka screenshot lag raha hai, team check kar legi."] }), busy(), busy()] }]);
    expect(paid.alert).toContain("payment screenshot");
    const garment = await last(["bdg hoodie hai?", { text: "", ...PICTURE, answers: [reply({ messages: ["Ye hoodie bohat achi hai. Aap ko isi tarah ki chahiye?"] }), busy(), busy()] }]);
    expect(garment.alert).toBe("");
  });
});

describe("an order that went wrong", () => {
  it("is for the team, and nothing to pay for once more", async () => {
    await talk(["bdg hoodie L order kar dein", DETAILS, { text: "", ...PICTURE }]);
    Object.assign(orders.orders[0]!, { placedAt: "2026-09-20T10:00:00Z", updatedAt: "2026-09-20T10:00:00Z" });
    const { said, alert } = await last(["bdg hoodie L dobara bhej dein, phat gayi hai"]);
    expect(said).not.toContain(ACCOUNT);
    expect(alert).toContain("phat gayi hai");
    expect(kept()).toEqual(["placed: BDG Hoodie L"]);
  });
});

describe("an order in the chat, without the AI", () => {
  it("asks for the address again when nobody could read what they wrote", async () => {
    const [, , unread] = await talk(["bdg hoodie L order kar dein", "Ali Raza", "G-9"]);
    expect(unread!.said).toContain("Mukammal address");
    expect(unread!.said).not.toContain("samjha nahi");
  });

  it("goes from the piece to the payment screenshot", async () => {
    const [shown, ordered, addressed, paid] = await talk(["bdg hoodie hai?", "L order kar dein", DETAILS, { text: "", ...PICTURE }]);
    expect(shown!.said).toContain("*BDG Hoodie*");
    expect(ordered!.said).toContain("*BDG Hoodie* (11111), size L");
    expect(ordered!.said).toContain("Mukammal address");
    expect(ordered!.said).not.toContain(ACCOUNT);
    expect(ordered!.alert).toBe("");
    expect(addressed!.said).toContain("*Total: Rs 2,750*");
    expect(addressed!.said).toContain(ACCOUNT);
    expect(addressed!.alert).toContain("New order #1001, waiting for payment");
    expect(addressed!.handoffs).toEqual([]);
    expect(paid!.said).toContain("screenshot mil gaya");
    expect(paid!.said).toContain("tracking ID");
    expect(paid!.alert).toContain("Payment proof for order #1001");
    expect(paid!.handoffs).toEqual(["Payment proof for order #1001"]);
    expect(kept()).toEqual(["placed: BDG Hoodie L"]);
  });

  it("asks for a size first, once more after a question in between, and then goes on", async () => {
    const [, asked, between, ordered] = await talk(["bdg hoodie hai?", "order kar dein", "delivery charges kitne hain?", "L"]);
    expect(asked!.said).toContain("Aap kaunsa size pehente hain?");
    expect(between!.said).toContain("Rs 250");
    expect(between!.said).toContain("Aur order ke liye: aap kaunsa size pehente hain?");
    expect(between!.alert).toBe("");
    expect(ordered!.said).toContain("*BDG Hoodie* (11111), size L");
  });

  it.each([
    ["the waist of jeans", ["levis 511 jeans hai?", "ye order kar dein", "32"], "waist kitne inches", "draft: Levi's 511 Black Jeans 32"],
    ["the number of shoes", ["runner shoes hain?", "ye order kar dein", "42"], "Aap kaunsa size pehente hain?", "draft: Runner Shoes 42"],
    ["a child's age", ["kids off white t shirt hai?", "order kar dein", "8 saal"], "bachay ki age", "draft: Kids Off White T Shirt 8Y"],
  ])("asks for %s", async (_what, messages, question, order) => {
    const [, asked] = await talk(messages);
    expect(asked!.said).toContain(question);
    if (question !== "waist kitne inches") expect(asked!.said).not.toContain("waist");
    expect(kept()).toEqual([order]);
  });

  it.each([
    [["bdg hoodie hai?", "2 order kar dein L"], "BDG Hoodie L × 2"],
    [["bdg hoodie hai?", "2 order kar dein", "L"], "BDG Hoodie L × 2"],
    [["levis 511 jeans hai?", "32 waist 2 order kar dein"], "Levi's 511 Black Jeans 32 × 2"],
    [["ny cap hai?", "3 le lunga"], "NY Cap × 3"],
    [["ny cap hai?", "I'll take 2"], "NY Cap × 2"],
    [["bdg hoodie hai?", "2 L aur 1 M order kar dein"], "BDG Hoodie L × 2, BDG Hoodie M"],
    [["runner shoes hain?", "42 order kar dein"], "Runner Shoes 42"],
  ])("takes the number they want: %j", async (messages, order) => {
    const { said } = await last(messages);
    expect(kept()).toEqual([`draft: ${order}`]);
    expect(said).not.toContain("1 piece likha hai");
  });

  it("says so when it can't tell how many they want", async () => {
    const { said } = await last(["bdg hoodie hai?", "ek mere liye ek bhai ke liye L order kar dein"]);
    expect(kept()).toEqual(["draft: BDG Hoodie L"]);
    expect(said).toContain('Order mein abhi *BDG Hoodie* ka 1 piece likha hai. Zyada chahiye hon to yahan "2 piece" likh dein.');
  });

  it("takes no wish for another piece along", async () => {
    await last(["black jeans hai?", "boss polo order kar dein, size L"]);
    expect(orders.orders.map(({ details }) => details.note)).toEqual([null]);
    orders = new MemoryOrderStore(catalog);
    await last(["boss polo black mein hai?", "boss polo order kar dein, size L"]);
    expect(orders.orders.map(({ details }) => details.note)).toEqual(["Colour: black"]);
  });

  it("asks for no size of a piece that has none", async () => {
    expect((await last(["ny cap order kar dein"])).said).toContain("*NY Cap* (66666): Rs 2,500");
  });

  it("leaves it to the team when they don't know their size, and lets go when they don't want it", async () => {
    expect((await last(["bdg hoodie hai?", "order kar dein", "pata nahi"])).handoffs).toHaveLength(1);
    const declined = await last(["bdg hoodie hai?", "order kar dein", "nahi chahiye"]);
    expect(declined.said).toBe("Koi baat nahi 😊 Kuch aur dikhaun?");
    expect(kept()).toEqual([]);
  });

  it("cancels it, and only when that is meant", async () => {
    const cancelled = await last(["bdg hoodie L order kar dein", DETAILS, "nahi rehne dein, cancel kar dein"]);
    expect(cancelled.said).toContain("order #1001 cancel kar diya hai");
    expect(cancelled.alert).toContain("was cancelled by the customer");
    await last(["bdg hoodie L order kar dein", DETAILS, "cancel mat karna"]);
    expect(kept()).toEqual(["cancelled: BDG Hoodie L", "draft: BDG Hoodie L"]);
  });

  it("isn't cancelled when they let go of something else, nor asked what they mean", async () => {
    const [, , , second, third] = await talk(["bdg hoodie L order kar dein", DETAILS, "black jeans dikhao", "nahi chahiye", "nahi rehne dein"]);
    expect(second!.said).toBe('Koi baat nahi 😊 Kuch aur dikhaun?\nAap ka order #1001 abhi khula hai. Cancel karna ho to yahan "cancel" likh dein.');
    expect(third!.said).toBe('Ji 😊 Aur kuch dekhna ho to bata dein.\nAap ka order #1001 abhi khula hai. Cancel karna ho to yahan "cancel" likh dein.');
    expect(kept()).toEqual(["draft: BDG Hoodie L"]);
  });

  it("answers what they ask about it, and says what it waits for", async () => {
    const [, days, , tracking] = await talk(["bdg hoodie L order kar dein", "order kitne din mein aata hai?", DETAILS, "tracking id kab milegi?"]);
    // Nobody filled in how long it takes.
    expect(days!.said).toMatch(/^Ye detail mere paas nahi hai[\s\S]*\nAap ke order #1001 ke liye bas ye reh gaya hai:/);
    expect(days!.handoffs).toEqual(["Asks about delivery (not filled in under Shop info)"]);
    expect(tracking!.said).toContain("Aap ka order #1001 payment ke baad dispatch hoga");
    expect(tracking!.handoffs).toEqual([]);
  });

  it("promises no account to those who want to pay on delivery", async () => {
    const { said, alert } = await last(["bdg hoodie L order kar dein, cash on delivery"]);
    expect(said).toContain("Phir team yahin bata degi ke cash on delivery ho sakti hai ya nahi.");
    expect(said).not.toMatch(/account/i);
    expect(alert).toBe("");
  });

  it("passes on what they want changed once the team has it", async () => {
    const paid = ["bdg hoodie L order kar dein", DETAILS, { text: "", ...PICTURE }];
    const [, , , moved, resized, cancelled, received, when] = await talk([...paid, "address House 7 kar dein", "size M kar dein", "order cancel kar dein", "payment mil gayi?", "kab tak ayega?"]);
    expect(moved!.said).toBe("Theek hai. Order #1001 team ke paas hai, aap ki ye baat team ko bata di hai. Wo isi chat mein aap ko confirm kar degi.");
    expect(moved!.alert).toContain('They wrote: "address House 7 kar dein"');
    expect(moved!.handoffs).toEqual(["Wants to change order #1001"]);
    expect(resized!.handoffs).toEqual(["Wants to change order #1001"]);
    expect(cancelled!.said).toContain("team ko bata diya hai ke aap order #1001 cancel karna chahte hain");
    expect(cancelled!.handoffs).toEqual(["Wants to cancel order #1001"]);
    for (const { said, handoffs } of [received!, when!]) {
      expect(said).toBe("Order #1001 team ke paas hai. Team payment check karke aap ka order dispatch kar degi aur tracking ID isi chat mein bhej degi.");
      expect(handoffs).toEqual([]);
    }
    expect(kept()).toEqual(["placed: BDG Hoodie L"]);
  });

  it("lets the team answer what went wrong with it", async () => {
    const paid = ["bdg hoodie L order kar dein", DETAILS, { text: "", ...PICTURE }];
    for (const text of ["order nahi mila abhi tak", "mera order galat aya hai"]) {
      orders = new MemoryOrderStore(catalog);
      const { said, handoffs } = await last([...paid, text]);
      expect(said, text).not.toContain("dispatch");
      expect(handoffs, text).toEqual(["Asks about their order (AI unavailable)"]);
    }
  });

  it("keeps an address that came before the order", async () => {
    const [first, ordered] = await talk([DETAILS, "bdg hoodie L order kar dein"]);
    expect(first!.said).toMatch(/have your address|address mil gaya/);
    expect(ordered!.said).toContain("Address: House 5, Street 2, Gulberg, Lahore");
    expect(ordered!.said).toContain(ACCOUNT);
  });

  it("takes \"bhijwa dein\" for an order, but not a wish for pictures", async () => {
    expect((await last(["bdg hoodie hai?", { text: "L mein bhijwa dein", answers: [] }])).bodies).toEqual([]);
    expect(kept()).toEqual(["draft: BDG Hoodie L"]);
    orders = new MemoryOrderStore(catalog);
    await talk(["bdg hoodie L mein hai?", "iski pic bhej dein"]);
    expect(kept()).toEqual([]);
  });

  it("takes a name and address for the one piece they talk about, and answers what they ask with it", async () => {
    const { said } = await last(["bdg hoodie hai?", "L mein hai?", "Ali Raza, House 5 Street 2 Gulberg Lahore. delivery charges kitne hain?"]);
    expect(said).toMatch(/^Delivery charge: Rs 250\.[\s\S]*\*Aap ka order #1001\*[\s\S]*Address: House 5 Street 2 Gulberg Lahore\n[\s\S]*0000-TEST-0000/);
    expect(kept()).toEqual(["draft: BDG Hoodie L"]);
  });

  it("asks what else it needs to know about that piece: the size, or which one it is", async () => {
    const [, asked, ordered] = await talk(["bdg hoodie hai?", DETAILS, "L"]);
    expect(asked!.said).toContain("Aap kaunsa size pehente hain?");
    expect(ordered!.said).toContain("House 5, Street 2, Gulberg, Lahore");
    expect(ordered!.said).toContain(ACCOUNT);
    expect(kept()).toEqual(["draft: BDG Hoodie L"]);
    orders = new MemoryOrderStore(catalog);
    const [, which, taken] = await talk(["hoodies dikhao", `${DETAILS}. delivery charges kitne hain?`, "bdg wali L order kar dein"]);
    expect(which!.said).toContain("Rs 250");
    expect(which!.said).toContain("Ab bata dein ke kaunsa piece order karna hai.");
    expect(taken!.said).toContain(ACCOUNT);
  });

  it("says when the account comes to those who ask for it before anything else", async () => {
    const { said } = await last(["account number bhej dein"]);
    expect(said).toContain("payment");
    expect(said).toContain("size");
    expect(said).not.toContain(ACCOUNT);
  });

  it("explains how to order right here, and takes the bare word", async () => {
    expect((await last(["order kaise karna hai?"])).said).toContain("order isi chat mein ho jayega");
    expect((await last(["order kaise karna hai?"], SITE)).said).toMatch(/shop\.example[\s\S]*Ya yahin bata dein/);
    expect((await last(["kya main order kar sakta hoon?"])).said).toContain("order isi chat mein ho jayega");
    await last(["bdg hoodie hai?", "L order"]);
    expect(kept()).toEqual(["draft: BDG Hoodie L"]);
  });

  it("says that the team checks a size nobody recorded", async () => {
    const { said, alert } = await last(["zara hoodie L order kar dein", DETAILS]);
    expect(said).toContain("Zara Hoodie ka size L team bhejne se pehle check karegi.");
    expect(said).toContain(ACCOUNT);
    expect(alert).toContain("size not recorded, please check the shelf");
  });

  it("lets the team check that size first, where the shop wants it so", async () => {
    const { said, handoffs } = await last(["zara hoodie L order kar dein", DETAILS], undefined, { checkSizeFirst: true });
    expect(said).not.toContain(ACCOUNT);
    expect(handoffs).toEqual(["Size to check for order #1001"]);
  });

  it("asks which of several pieces, instead of taking one", async () => {
    const { said } = await last(["hoodie dikhao", "ye order kar dein"]);
    expect(said).not.toContain("Aap ka order:");
    expect(kept()).toEqual([]);
  });
});

describe("an order with the website's button", () => {
  it("goes straight to the desk, several pieces as one order", async () => {
    const [ordered, addressed] = await talk([`${fromSite(hoodie, "L", 42)}\n\n${fromSite(cap, null)}`, DETAILS], SITE);
    expect(ordered!.said).toContain("1. *BDG Hoodie* (11111), size L");
    expect(ordered!.said).toContain("2. *NY Cap* (66666)");
    expect(ordered!.alert).toBe("");
    expect(addressed!.said).toContain("Rs 5,250");
    expect(addressed!.alert).toContain("Chest 42 in");
    expect(kept()).toEqual(["draft: BDG Hoodie L, NY Cap"]);
  });

  it("takes the pieces that are settled and asks for the size of the others", async () => {
    const unsure = productOrderText({ ...polo, href: "/product/88888" }, "unsure", SITE);
    const { said } = await last([`${fromSite(cap, null)}\n\n${unsure}`], SITE);
    expect(said).toContain("*NY Cap* (66666)");
    expect(said).toMatch(/chest/i);
    expect(kept()).toEqual(["draft: NY Cap"]);
  });

  it("has the AI answer what they asked with it, above the order", async () => {
    const { said, alert } = await last([{ text: `${fromSite(hoodie, "L")}\n\nkya ye warm hai?`, answers: [hands("Asks whether BDG Hoodie is warm", "Ye team check karke bata degi.")] }], SITE);
    expect(said).toMatch(/^Ye team check karke bata degi\.\nAap ka order:/);
    expect(alert).toContain("Asks whether BDG Hoodie is warm");
  });
});

describe("an order the AI makes out", () => {
  it("is taken from its handoff, without calling the team in", async () => {
    const { said, alert, handoffs } = await last([{ text: "bdg hoodie wali L mein bhijwa dein", answers: [hands("Wants to order: BDG Hoodie, size L")] }]);
    expect(said).toMatch(/^Ji zaroor! Aap ka order:/);
    expect(alert).toBe("");
    expect(handoffs).toEqual([]);
    expect(kept()).toEqual(["draft: BDG Hoodie L"]);
  });

  it("keeps each piece's size and number", async () => {
    await last([{ text: "2 bdg hoodie L aur aik levis 511 jeans 32 chahiye", answers: [hands("Wants to order: BDG Hoodie, size L, 2 pieces; Levi's 511 Black Jeans, size 32")] }]);
    expect(kept()).toEqual(["draft: BDG Hoodie L × 2, Levi's 511 Black Jeans 32"]);
  });

  it("is taken also when the model lets it go by", async () => {
    const misses = reply({ messages: ["Delivery mein 2 se 3 din lagte hain.", "Yahan se order kar dein: {{order:P1:L}}"] });
    const { said, handoffs } = await last(["bdg hoodie hai?", { text: "L order kar dein, delivery kab tak hogi?", answers: [misses] }]);
    expect(said).toContain("*BDG Hoodie* (11111), size L");
    expect(handoffs).toEqual([]);
    expect(kept()).toEqual(["draft: BDG Hoodie L"]);
    // "Shall I?" is still only a question.
    orders = new MemoryOrderStore(catalog);
    await talk(["bdg hoodie hai?", { text: "L order kar dun to kab tak milega?", answers: [reply({ messages: ["Team aap ko din bata degi."] })] }]);
    expect(kept()).toEqual([]);
  });

  it("isn't taken in a size they never said", async () => {
    const { said, handoffs } = await last([{ text: "bdg hoodie bhijwa dein", answers: [hands("Wants to order: BDG Hoodie, size L"), hands("Wants to order: BDG Hoodie, size L")] }]);
    expect(said).toContain("size");
    expect(said).not.toContain("Aap ka order:");
    expect(handoffs).toEqual([]);
    expect(kept()).toEqual([]);
  });

  it("is never called placed or paid by the model", async () => {
    const { said, bodies } = await last([{ text: "bdg hoodie L le lunga, ye garam hai?", answers: [hands("Wants to order: BDG Hoodie, size L", "Aap ka order place ho gaya hai!"), hands("Wants to order: BDG Hoodie, size L", "Team check karke bata degi.")] }]);
    expect(bodies[1]).toContain("never say that an order is noted, placed");
    expect(said).toMatch(/^Team check karke bata degi\.\nAap ka order:/);
  });

  it("isn't said to be noted either, nor in another language than theirs", async () => {
    const { said, bodies } = await last([{ text: "Hi, do you have the BDG hoodie in large? I want to order 2", answers: [hands("Wants to order: BDG Hoodie, size L, 2 pieces", "Order note le li hai, team isay jald process karay gi."), hands("Wants to order: BDG Hoodie, size L, 2 pieces", "Yes, it comes in large. Good choice!")] }]);
    expect(bodies[1]).toContain("they write in English and your reply is in Roman Urdu");
    expect(said).toMatch(/Good choice!\nHere's your order:\n\n\*BDG Hoodie\* \(11111\), size L \(chest 41-43 in\) × 2/);
  });

  it("promises no account that doesn't follow", async () => {
    const promise = reply({ messages: ["Sure! Here is our bank account for the payment 👇"] });
    const { said, bodies } = await last([{ text: "which account do you use?", answers: [promise, promise] }]);
    expect(bodies[1]).toContain("you have no payment account to give");
    expect(said).not.toContain("👇");
    expect(said).not.toContain(ACCOUNT);
  });

  it("tells the model about their order, and lets it name its number", async () => {
    const { said, bodies } = await last([
      "bdg hoodie L order kar dein",
      { text: DETAILS, answers: [reads(theirs)] },
      { text: "mera order kab tak ayega?", answers: [reads({ rest: "mera order kab tak ayega?" }), reply({ messages: ["Payment ka screenshot milne ke baad team order #1001 dispatch kar degi."] })] },
    ]);
    expect(said).toBe("Payment ka screenshot milne ke baad team order #1001 dispatch kar degi.");
    expect(bodies[1]).toContain("THEIR ORDER: order #1001 (BDG Hoodie, size L)");
    // Neither the account nor where they live is the model's to know.
    expect(bodies[1]).not.toContain(ACCOUNT);
    for (const secret of ["House 5", "Ali Raza", "1234567"]) expect(bodies[1]).not.toContain(secret);
  });

  it("gets the rest of a message whose address the desk took", async () => {
    const { said, bodies, alert } = await last([
      "bdg hoodie L order kar dein",
      { text: `${DETAILS}. delivery kitne din mein hogi?`, answers: [reads({ ...theirs, rest: "delivery kitne din mein hogi?" }), hands("Asks about the delivery time", "Delivery ka time team isi chat mein bata degi.")] },
    ]);
    expect(said).toMatch(/^Delivery ka time team isi chat mein bata degi\.\n\*Aap ka order #1001\*/);
    expect(bodies[1]).not.toContain("0300 1234567");
    expect(alert).toContain("Asks about the delivery time");
    expect(alert).toContain("New order #1001, waiting for payment");
  });

  it("shows the team the size as it is in the order now", async () => {
    const { alert } = await last([
      "bdg hoodie L order kar dein",
      { text: DETAILS, answers: [reads(theirs)] },
      { text: "sorry XL kar dein", answers: [reads({ changes: [{ piece: 1, size: "XL", quantity: 0, remove: false, extra: false }] })] },
      { text: "delivery kitne din mein hoti hai?", answers: [reads({ rest: "delivery kitne din mein hoti hai?" }), hands("Asks about the delivery time", "Team bata degi.")] },
    ]);
    expect(alert).toContain("Asks about the delivery time");
    expect(alert).toContain("Size: XL");
    expect(alert).not.toContain("Size: L");
  });

  it("changes a size and adds a piece in one message", async () => {
    const { said } = await last([
      "bdg hoodie L order kar dein",
      { text: DETAILS, answers: [reads(theirs)] },
      { text: "L ki jagah XL kar dein aur aik cap bhi", answers: [reads({ changes: [{ piece: 1, size: "XL", quantity: 0, remove: false, extra: false }], rest: "aik cap bhi" }), hands("Wants to order: NY Cap")] },
    ]);
    expect(said).toContain("Rs 5,250");
    expect(kept()).toEqual(["draft: BDG Hoodie XL, NY Cap"]);
  });
});

describe("an order the team has already", () => {
  const paid: Said[] = ["bdg hoodie L order kar dein", { text: DETAILS, answers: [reads(theirs)] }, { text: "", ...PICTURE, answers: [proof()] }];

  it("isn't taken a second time, with the AI or without it, unless they want one more", async () => {
    for (const how of [[...paid], ["bdg hoodie L order kar dein, cash on delivery", DETAILS]] as Said[][]) {
      for (const again of ["ok order confirm kar dein", "bdg hoodie jaldi bhijwa dein", { text: "bhai wohi hoodie meri behan ke liye thi, order final samjhein", answers: [hands("Wants to order: BDG Hoodie (11111), size L")] }] as Said[]) {
        orders = new MemoryOrderStore(catalog);
        const { said } = await last([...how, again]);
        expect(said).toMatch(/order #1001/i);
        expect(said).not.toContain("#1002");
        expect(orders.orders).toHaveLength(1);
      }
      const more = await last([...how, "ok order confirm kar dein", "aik aur order kar dein"]);
      expect(more.said).toContain("*Aap ka order #1002*");
      orders = new MemoryOrderStore(catalog);
      expect((await last([...how, "M bhi order kar dein"])).said).toContain("size M");
      expect(orders.orders).toHaveLength(2);
    }
  });

  it("reaches the team in one alert when they want it changed and ask something, too", async () => {
    const { said, alert, handoffs } = await last([...paid, { text: "address House 7 kar dein, delivery kab hogi?", answers: [hands("Asks about the delivery time", "Delivery ka din team bata degi.")] }]);
    expect(said).toMatch(/^Delivery ka din team bata degi\.\n+Theek hai\. Order #1001 team ke paas hai, aap ki ye baat team ko bata di hai\./);
    expect(alert).toContain('They wrote: "address House 7 kar dein, delivery kab hogi?"');
    expect(alert).not.toContain("A customer needs you");
    expect(handoffs).toEqual(["Wants to change order #1001"]);
  });

  it("still calls it for a question on its own, and tells it of all they want with a change", async () => {
    const person = await last([...paid, "address House 7 kar dein, kisi insaan se baat karni hai"]);
    expect(person.alert).toContain('They wrote: "address House 7 kar dein, kisi insaan se baat karni hai"');
    orders = new MemoryOrderStore(catalog);
    const question = await last([...paid, { text: "delivery kab hogi?", answers: [hands("Asks about the delivery time", "Delivery ka din team bata degi.")] }]);
    expect(question.handoffs).toEqual(["Asks about the delivery time"]);
  });
});

describe("a picture while the payment is awaited", () => {
  const awaited: Said[] = ["bdg hoodie L order kar dein", { text: DETAILS, answers: [reads(theirs)] }];

  it("is the payment, with what it says for the team", async () => {
    const { said, alert } = await last([...awaited, { text: "", ...PICTURE, answers: [proof({ amount: 2_000 })] }]);
    expect(said).toContain("screenshot mil gaya");
    // That it falls short is for the team alone.
    expect(said).not.toContain("2,000");
    expect(alert).toContain("Rs 2,000");
    expect(alert).toContain("TID123");
  });

  it("is a piece they ask about when it shows no payment", async () => {
    const { said, handoffs } = await last([
      ...awaited,
      { text: "ye hai?", ...PICTURE, answers: [proof({ is_payment: false, amount: 0 }), reply({ picture: { shows: "a red shirt", text: "" }, messages: ["Team dekh kar batayegi."], handoff: { requested: true, reason: "Sent a picture" } })] },
    ]);
    expect(said).not.toContain("screenshot mil gaya");
    expect(handoffs).toEqual(["Sent a picture, which piece is it? a red shirt"]);
    expect(kept()).toEqual(["draft: BDG Hoodie L"]);
  });

  it("goes to the team also when it didn't open, or came as a PDF", async () => {
    for (const unopened of ["photo", "document"] as const) {
      orders = new MemoryOrderStore(catalog);
      const { said, alert, handoffs } = await last([...awaited, { text: "", unopened }]);
      expect(said).toContain(unopened === "photo" ? "Payment ka screenshot mil gaya" : "Payment ki file mil gayi");
      expect(alert).toContain("It is only in the chat on the bot's phone.");
      expect(handoffs).toEqual(["Payment proof for order #1001"]);
      expect(kept()).toEqual(["placed: BDG Hoodie L"]);
    }
  });
});

describe("a payment in a chat the bot leaves unanswered", () => {
  const awaited: Said[] = ["bdg hoodie L order kar dein", DETAILS];

  it("reaches the team while the owner has the chat, and nothing else does", async () => {
    const paid = await last([...awaited, { owner: "Ji bhai, bhej dein" }, { text: "", ...PICTURE, paused: true, answers: [proof()] }]);
    expect(paid.said).toBe("");
    expect(paid.alert).toContain("Payment proof for order #1001");
    expect(paid.alert).toContain("You have taken over that chat, so the bot sent them nothing.");
    expect(paid.handoffs).toEqual(["Payment proof for order #1001"]);
    expect(kept()).toEqual(["placed: BDG Hoodie L"]);
    for (const text of ["order cancel kar dein", "delivery kab hogi?", "M kar dein", "ok"]) {
      orders = new MemoryOrderStore(catalog);
      expect(await last([...awaited, { text, paused: true }]), text).toMatchObject({ said: "", alert: "", handoffs: [] });
      expect(kept(), text).toEqual(["draft: BDG Hoodie L"]);
    }
  });

  it("is thanked for when they write too fast for the rest", async () => {
    const { said, alert } = await last([...awaited, { text: "payment kar di hai", tooFast: true }]);
    expect(said).toContain("Payment ka screenshot yahan bhej dein");
    expect(alert).toContain("Order #1001: they say they have paid");
    expect(await last([...awaited, { text: "hello?", tooFast: true }])).toMatchObject({ said: "", alert: "" });
  });

  it("goes to the team alone when the owner starts to write before the bot's thanks are out", async () => {
    const { said, alert, handoffs } = await last([...awaited, { text: "", ...PICTURE, ownerWrites: true }]);
    expect(said).toBe("");
    expect(alert).toContain("You have taken over that chat, so the bot sent them nothing.");
    expect(handoffs).toEqual(["Payment proof for order #1001"]);
  });
});

describe("a payment besides the open order", () => {
  it("is one alert for the team, also when they order something more with it", async () => {
    const { said, alert, handoffs } = await last(["bdg hoodie L order kar dein", DETAILS, "payment kar di hai, aik ny cap bhi order kar dein"]);
    expect(said).toContain("*Total: Rs 5,250*");
    expect(said).toContain("poori raqam dobara na bhejein");
    expect(alert.match(/Order #1001/g)).toHaveLength(1);
    expect(alert).toContain("⚠️ The total was Rs 2,750, now it is Rs 5,250.");
    expect(handoffs).toEqual(["Says they paid for order #1001"]);
  });

  it("reaches it as well from someone the bot has no order of, whatever it was called in for before", async () => {
    const pays = reply({ picture: { shows: "a payment screenshot", text: "Rs 2,750 sent" }, messages: ["Shukriya! Team payment check kar legi."], handoff: { requested: true, reason: "Sent a payment screenshot" } });
    const { said, alert, handoffs } = await last(["kisi insaan se baat karni hai", { text: "", ...PICTURE, answers: [pays] }]);
    expect(said).toContain("Team payment check kar legi.");
    expect(alert).toContain("payment screenshot");
    expect(handoffs).toHaveLength(1);
  });
});

describe("a total that didn't reach them", () => {
  it("goes out again with their next message", async () => {
    const [, , , again] = await talk(["bdg hoodie hai?", "L order kar dein", { text: DETAILS, lost: true }, "hello?"]);
    expect(again!.said).toContain("*Total: Rs 2,750*");
    expect(again!.said).toContain(ACCOUNT);
  });

  it("is left to the owner who wrote instead, until the customer asks for the account", async () => {
    const [, untold, after, asked] = await talk(["bdg hoodie L order kar dein", { text: DETAILS, ownerWrites: true }, { owner: "Main dekhta hun" }, "ok", "account number?"]);
    expect(untold!.said).toBe("");
    expect(untold!.alert).toContain("Please send them the total and your account there.");
    expect(after!.said).not.toContain(ACCOUNT);
    expect(asked!.said).toContain("*Total: Rs 2,750*");
    expect(asked!.said).toContain(ACCOUNT);
  });
});

describe("something sent along with their address", () => {
  const video = { ...PICTURE, fromVideo: true };

  it("is answered as well, and the address is kept", async () => {
    const voice = await last(["bdg hoodie L order kar dein", { text: DETAILS, unopened: "voice" }]);
    expect(voice.said).toMatch(/^Maazrat, aap ka voice note samajh nahi aaya[\s\S]*\*Aap ka order #1001\*[\s\S]*Address: House 5/);
    expect(voice.handoffs).toEqual(["Sent a voice note the bot couldn't make out"]);
    for (const picture of [PICTURE, video]) {
      orders = new MemoryOrderStore(catalog);
      const seen = reply({ picture: { shows: "a red shirt", text: "" }, messages: ["Team dekh kar batayegi."], handoff: { requested: true, reason: "Sent a picture" } });
      const { said, bodies, alert } = await last(["bdg hoodie L order kar dein", { ...picture, text: DETAILS, answers: [reads(theirs), seen] }]);
      expect(said).toContain("Address: House 5, Street 2, Gulberg, Lahore");
      expect(said).toContain(ACCOUNT);
      expect(bodies).toHaveLength(2);
      expect(bodies[1]).not.toContain("House 5");
      expect(alert).toContain("a red shirt");
    }
  });
});

describe("where the bot can't take it", () => {
  it("hands the order to the team while the database is down", async () => {
    orders.down = true;
    const { said, handoffs } = await last(["bdg hoodie L order kar dein"]);
    expect(said).toContain("team");
    expect(said).not.toContain("Aap ka order:");
    expect(handoffs).toEqual(["Wants to order: BDG Hoodie, size L"]);
  });

  it("hands over a bulk order, and more pieces than one parcel holds", async () => {
    for (const text of ["bdg hoodie L bulk order karna hai", "bdg hoodie L 40 piece order kar dein"]) expect((await last([text])).handoffs, text).toHaveLength(1);
    expect(kept()).toEqual([]);
  });

  it("still lets them ask for a person, with an order open", async () => {
    const { handoffs } = await last(["bdg hoodie L order kar dein", "kisi insaan se baat karni hai"]);
    expect(handoffs).toEqual(["Customer asked for a person"]);
  });
});
