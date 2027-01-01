import { describe, expect, it, vi } from "vitest";
import { GUIDE, hoodie, jeans, plainHoodie } from "../agent/test-chat";
import type { ShopStatus } from "../shop/settings";
import { OrderDesk } from "./desk";
import { isDeskReason } from "./reasons";
import { lineFor, type SavedOrder } from "./order";
import { ACCOUNTS, cap, DETAILS, M, NOW, OPEN, picture, reading, seen, setup, SHOP, waiting, type Options } from "./test-desk";

describe("taking an order", () => {
  it("asks for the name and address, then sends the total with the accounts, and tells the owner once", async () => {
    const { store, desk } = setup();
    const opened = await (await desk()).take([M]);
    expect(opened!.messages).toHaveLength(1);
    expect(opened!.messages[0]).toContain("*BDG Hoodie* (11111), size M (chest 38-40 in): Rs 2,500");
    expect(opened!.messages[0]).toContain("• Aap ka naam\n• Mukammal address (ghar, gali, area, sheher)\n• Apna exact chest inches mein (recommended, sahi fitting ke liye)\n");
    expect(opened!.messages[0]).toContain("yehi WhatsApp number");
    expect(opened!.alert).toBeUndefined();
    expect(store.orders).toMatchObject([{ number: 1001, status: "draft", details: { phone: "923001112223" } }]);

    const answered = await (await desk()).hear(DETAILS);
    expect(answered!.messages[0]).toContain("*Aap ka order #1001*");
    expect(answered!.messages[0]).toContain("*Total: Rs 2,750*");
    expect(answered!.messages[0]).toContain("Naam: Ali Raza\nPhone: 0300 1112223\nAddress: House 5, Street 2, Gulberg, Lahore");
    expect(answered!.messages[1]).toContain(ACCOUNTS);
    expect(answered!.told).toEqual({ name: "Ali Raza", location: "Lahore" });
    expect(answered!.alert).toMatchObject({ handoff: false });
    expect(answered!.alert!.text).toContain("🛒 New order #1001, waiting for payment");

    const changed = await (await desk()).hear("Address: House 9, Street 3, Gulberg, Lahore");
    expect(changed!.messages[0]).toContain("House 9");
    expect(changed!.alert).toBeUndefined();
  });

  it("says that the pieces are in stock, with the size that is still to be looked for, until they have paid", async () => {
    const { desk } = setup({ checkedNow: true });
    const opened = await (await desk()).take([M, lineFor(plainHoodie, "L", 1, GUIDE)!]);
    expect(opened!.messages[0]).toMatch(/Rs 2,500\n✅ Sab stock mein hain \(abhi check kiya hai\)\nZara Hoodie ka size L team bhejne se pehle check karegi\.\n\n/);
    const summed = await (await desk()).hear(DETAILS);
    expect(summed!.messages[0]).toContain("\n\n✅ Sab stock mein hain (abhi check kiya hai)\nZara Hoodie ka size L team bhejne se pehle check karegi.\n");
    await (await desk()).hear("", picture);
    const later = await (await desk()).hear("Address: House 9, Street 3, Gulberg, Lahore");
    expect(later!.messages.join("\n")).not.toContain("stock mein");
    // Without word from the till: only what the data says.
    expect((await (await setup().desk()).take([M]))!.messages[0]).toMatch(/Rs 2,500\n✅ Stock mein hai\n\n/);
  });

  it("asks only for what is missing", async () => {
    const { desk } = setup();
    await (await desk()).take([M]);
    const named = await (await desk()).hear("Name: Ali Raza");
    expect(named!.messages).toEqual(["Theek hai 👍 Order bhejne ke liye bas ye reh gaya hai:\n• Mukammal address (ghar, gali, area, sheher)"]);
    const placed = await (await desk()).hear("Address: House 5, Street 2, Gulberg");
    expect(placed!.messages).toEqual(["Theek hai 👍 Order bhejne ke liye bas ye reh gaya hai:\n• Aap ka sheher"]);
    expect((await (await desk()).hear("lhr"))!.messages[0]).toContain("Address: House 5, Street 2, Gulberg, Lahore");
  });

  it("reads a form by itself, with the size, the number and how they pay", async () => {
    const { store, desk, asked } = setup({ answers: [reading({ rest: "never asked" })] });
    await (await desk()).take([M]);
    const answered = await (await desk()).hear("Name: Ali Raza\nFather name: Raza Ahmed\nAddress: House 5, Street 2, Gulberg, Lahore\nSize: L\nQuantity: 2");
    expect(asked).toEqual([]);
    expect(answered!.rest).toBeUndefined();
    expect(answered!.messages[0]).toContain("size L (chest 41-43 in) × 2 = Rs 5,000");
    expect(store.orders[0]!.details).toMatchObject({ name: "Ali Raza", address: "House 5, Street 2, Gulberg, Lahore", city: "Lahore" });
    const cash = setup({ answers: [reading({ rest: "never asked" })] });
    await (await cash.desk()).take([M]);
    expect((await (await cash.desk()).hear(`${DETAILS}\nPayment: COD`))!.outcome).toBe("order_cod");
    expect(cash.asked).toEqual([]);
  });

  it("keeps what they put a name to, also where the AI overlooks it", async () => {
    const { store, desk } = setup({ answers: [reading({ rest: "gift hai" })] });
    await (await desk()).take([M]);
    const answered = await (await desk()).hear(`${DETAILS}\ngift hai`);
    expect(answered!.messages[0]).toContain("Naam: Ali Raza");
    expect(store.orders[0]!.details).toMatchObject({ name: "Ali Raza", city: "Lahore" });
  });

  it("asks for the city when only a road is named after one, whatever the AI makes of it", async () => {
    const { store, desk } = setup({ answers: [reading({ name: "Ali Raza", address: "House 12, Samanabad, Multan Road", city: "Multan" })] });
    await (await desk()).take([M]);
    expect((await (await desk()).hear("Ali Raza, House 12, Samanabad, Multan Road"))!.messages).toEqual(["Theek hai 👍 Order bhejne ke liye bas ye reh gaya hai:\n• Aap ka sheher"]);
    expect(store.orders[0]!.details.city).toBeNull();
  });

  it("says that it is one piece when a number in their message couldn't be placed", async () => {
    const { desk } = setup();
    const opened = await (await desk()).take([M], { uncounted: true });
    expect(opened!.messages.at(-1)).toBe('Order mein abhi *BDG Hoodie* ka 1 piece likha hai. Zyada chahiye hon to yahan "2 piece" likh dein.');
    expect((await (await desk()).hear("2 piece"))!.messages.join("\n")).toContain("Aap ka naam");
    expect((await desk()).open!.lines[0]!.quantity).toBe(2);
  });

  it("asks for a phone number when WhatsApp hides theirs", async () => {
    const { desk } = setup({ chatId: "123456789012345@lid" });
    const opened = await (await desk()).take([M]);
    expect(opened!.messages[0]).toContain("• Aap ka mobile number");
    expect(opened!.messages[0]).not.toContain("yehi WhatsApp number");
  });

  it("uses the last parcel's details for the next order", async () => {
    const { store, desk } = await waiting();
    await (await desk()).hear("", picture);
    expect(store.orders[0]!.status).toBe("placed");
    const again = await (await desk()).take([lineFor(cap, null)!]);
    expect(again!.messages[0]).toContain("*Aap ka order #1002*");
    expect(again!.messages[0]).toContain("Naam: Ali Raza");
    expect(again!.messages[1]).toContain(ACCOUNTS);
  });

  it("adds another piece to the order that is open, and changes the size of one that is in it", async () => {
    const { store, desk } = await waiting();
    const more = await (await desk()).take([lineFor(jeans, "32", 2, GUIDE)!]);
    expect(more!.messages[0]).toContain("*Total: Rs 7,750*");
    await (await desk()).take([lineFor(hoodie, "L", 1, GUIDE)!]);
    expect(store.orders[0]!.lines.map(({ name, size, quantity }) => `${name} ${size} ${quantity}`)).toEqual(["Levi's 511 Black Jeans 32 2", "BDG Hoodie L 1"]);
  });

  it("doesn't send the accounts twice for the same order", async () => {
    const { desk } = await waiting();
    const same = await (await desk()).take([M]);
    expect(same!.messages).toEqual(["Theek hai! Payment karke screenshot yahan bhej dein."]);
  });

  it("starts anew after a week, and lets the old one go", async () => {
    const { store } = await waiting();
    const later = setup({ store, now: new Date("2026-10-08T16:00:00Z") });
    expect((await later.desk()).open).toBeNull();
    const again = await (await later.desk()).take([lineFor(cap, null)!]);
    expect(store.orders.map(({ status }) => status)).toEqual(["cancelled", "draft"]);
    expect(again!.messages[0]).toContain("#1002");
    expect(again!.messages[0]).not.toContain("BDG Hoodie");
  });

  it("lets the team check an unrecorded size, before the payment when the owner wants that", async () => {
    const line = lineFor(plainHoodie, "L", 1, GUIDE)!;
    const paysFirst = setup();
    await (await paysFirst.desk()).take([line]);
    const sent = await (await paysFirst.desk()).hear(DETAILS);
    expect(sent!.messages[0]).toContain("Zara Hoodie ka size L team bhejne se pehle check karegi.");
    expect(sent!.messages[1]).toContain(ACCOUNTS);
    expect(sent!.alert!.text).toContain("size not recorded, please check the shelf");

    const checksFirst = setup({ shop: { checkSizeFirst: true } });
    await (await checksFirst.desk()).take([line]);
    const held = await (await checksFirst.desk()).hear(DETAILS);
    expect(held!.messages.join("\n")).not.toContain("TEST");
    expect(held!.messages[1]).toContain("Pehle team aap ka size check karegi");
    expect(held!.alert).toMatchObject({ handoff: true, reason: "Size to check for order #1001" });
    // Nobody is asked to pay before that.
    expect((await checksFirst.desk()).reminder()).toBeNull();
    // Without the AI a picture may be anything, and they were sent no account yet.
    expect(await (await checksFirst.desk()).hear("", picture)).toBeNull();
  });

  it("names a piece that sold out meanwhile, and goes on with the rest", async () => {
    const { store } = await waiting();
    await (await setup({ store }).desk()).take([lineFor(cap, null)!]);
    const gone = { ...hoodie, variants: hoodie.variants.map((variant) => ({ ...variant, stockQty: variant.size === "M" ? 0 : 3 })) };
    const now = setup({ store, catalog: [gone, cap] });
    const next = await (await now.desk()).hear("Address: House 9, Street 3, Gulberg, Lahore");
    expect(next!.messages[0]).toBe("Sorry, *BDG Hoodie*, size M abhi khatam ho gaya hai, is liye order mein nahi raha.");
    expect(next!.messages[1]).toContain("NY Cap");
    expect(next!.messages[1]).not.toContain("BDG Hoodie");
  });

  it("goes on without it when the database can't be reached", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { store, desk } = setup();
    const open = await desk();
    store.down = true;
    expect(await open.take([M])).toBeNull();
    expect(await OrderDesk.at({ store, conversationId: "c", shop: SHOP, status: OPEN, now: NOW, language: "en", catalog: new Map(), customer: { chatId: "x" } })).toBeNull();
    quiet.mockRestore();
  });
});

describe("a message while the order is open", () => {
  it("cancels it, and tells the owner who was told of it", async () => {
    const early = setup();
    await (await early.desk()).take([M]);
    const before = await (await early.desk()).hear("order cancel kar do");
    expect(before).toMatchObject({ outcome: "order_cancelled", messages: ["Theek hai, aap ka order #1001 cancel kar diya hai. Kuch aur dekhna ho to yahan likh dein."] });
    expect(before!.alert).toBeUndefined();
    expect(early.store.orders[0]!.status).toBe("cancelled");

    const { desk } = await waiting();
    expect((await (await desk()).hear("cancel"))!.alert).toMatchObject({ handoff: false });
  });

  it("isn't cancelled when they only don't want one thing about it, whatever the AI makes of that", async () => {
    const { store, desk } = await waiting({ answers: [reading({ wants: "cancel" }), reading({ wants: "cancel" })], replies: [["Aap ke order #1001 ke liye: payment karke screenshot yahan bhej dein."]] });
    for (const text of ["gift wrap nahi chahiye", "bas M wala nahi chahiye mujhe"]) expect(await (await desk()).hear(text), text).toBeNull();
    expect(store.orders[0]!.status).toBe("draft");
  });

  it("isn't cancelled by a no to another piece that was just shown, only when they name the order", async () => {
    const { store, desk } = await waiting({ shownLast: [cap.id] });
    expect(await (await desk()).hear("rehne dein")).toBeNull();
    expect(store.orders[0]!.status).toBe("draft");
    expect((await (await desk()).hear("order cancel kar dein"))!.messages[0]).toContain("#1001");
    expect(store.orders[0]!.status).toBe("cancelled");
  });

  it("tells them that it wasn't cancelled, and what it waits for", async () => {
    const { store, desk } = await waiting();
    expect((await (await desk()).hear("mera order cancel to nahi hua?"))!.messages).toEqual([
      "Aap ka order #1001 cancel nahi hua 👍\n\nAap ka order #1001 payment ke baad dispatch hoga: payment karke screenshot yahan bhej dein, phir team order bhej kar tracking ID isi chat mein de degi.",
    ]);
    expect((await (await desk()).hear("kal payment kar dunga"))!.messages).toEqual(["Theek hai! Payment karke screenshot yahan bhej dein."]);
    expect(store.orders[0]!.status).toBe("draft");
  });

  it("takes out the one piece they name", async () => {
    const { store, desk } = await waiting();
    await (await desk()).take([lineFor(cap, null)!]);
    const dropped = await (await desk()).hear("cap nahi chahiye");
    expect(dropped!.messages[0]).toContain("*Total: Rs 2,750*");
    expect(store.orders[0]!.lines.map(({ name }) => name)).toEqual(["BDG Hoodie"]);
    expect((await (await desk()).hear("hoodie nahi chahiye"))!.outcome).toBe("order_cancelled");
  });

  it("asks which size when they only say that it changes", async () => {
    const { store, desk } = await waiting();
    const asked = await (await desk()).hear("size change karna hai");
    expect(asked!.messages).toEqual(["Theek hai! Order #1001 ke liye *BDG Hoodie* ke ye sizes hain: S, M, L, XL. Kaunsa size chahiye?"]);
    await (await setup({ store, replies: [asked!.messages] }).desk()).hear("L");
    expect(store.orders[0]!.lines[0]!.size).toBe("L");
  });

  it("goes back from cash on delivery to a transfer before the address is in", async () => {
    const { store, desk } = setup();
    await (await desk()).take([M]);
    await (await desk()).hear("cash on delivery kar dein");
    expect(store.orders[0]!.cod).toBe(true);
    await (await desk()).hear("cod nahi, online kar dunga");
    expect(store.orders[0]!.cod).toBe(false);
    expect((await (await desk()).hear(DETAILS))!.messages[1]).toContain(ACCOUNTS);
  });

  it("says what it waits for when they ask when it comes", async () => {
    const { desk } = setup();
    expect((await desk()).waitsFor()).toBeNull();
    const { store } = setup();
    await (await setup({ store }).desk()).take([M]);
    expect((await setup({ store }).desk()).waitsFor()).toContain("Mukammal address");
    await (await setup({ store }).desk()).hear(DETAILS);
    expect((await setup({ store }).desk()).waitsFor()).toContain("payment ke baad dispatch hoga");
  });

  it("answers what is about paying", async () => {
    const { desk } = await waiting();
    expect((await (await desk()).hear("account number dobara bhej dein"))!.messages[0]).toContain(ACCOUNTS);
    expect((await (await desk()).hear("ok"))!.messages).toEqual(["Theek hai! Payment karke screenshot yahan bhej dein."]);
    // Who has paid isn't asked to pay.
    expect((await (await desk()).hear("payment kar di hai"))!.messages[0]).toContain("Payment ka screenshot yahan bhej dein");
    expect((await (await desk()).hear("ok"))!.messages[0]).toContain("Payment ka screenshot yahan bhej dein");
  });

  it("hands cash on delivery to the team, once it knows where to", async () => {
    const { store, desk } = setup();
    await (await desk()).take([M]);
    const early = await (await desk()).hear("cash on delivery chahiye");
    expect(early!.messages[0]).toContain("bas ye reh gaya hai");
    const cod = await (await desk()).hear(DETAILS);
    expect(cod!.messages.join("\n")).not.toContain("TEST");
    expect(cod!.messages[1]).toContain("Cash on delivery ke liye team aap ka order #1001 isi chat mein aap se confirm kar legi.");
    expect(cod!.alert).toMatchObject({ handoff: true, reason: "Wants cash on delivery for order #1001" });
    expect(store.orders[0]).toMatchObject({ status: "placed", cod: true });

    // They needn't wait for the team to pay by transfer.
    expect((await (await desk()).hear("account"))!.messages[0]).toContain(ACCOUNTS);
    expect(await (await desk()).hear("delivery kab hogi?")).toBeNull();
    const paid = await (await setup({ store, answers: [seen({})] }).desk()).hear("", picture);
    expect(paid!.messages[0]).toContain("Payment ka screenshot mil gaya, shukriya!");
    expect(paid!.alert!.text).toContain("💰 Payment proof for order #1001");
    expect(store.orders[0]!.internalNote).toContain("Wants cash on delivery\nPayment proof, ");
    // How much of it has come is for the team to see: until then they pay the courier, as they asked.
    expect(paid!.alert!.text).toContain("They had asked for cash on delivery.");
    expect(store.orders[0]!.cod).toBe(true);
  });

  it("corrects the part of the address they name, with and without the AI", async () => {
    const byRules = await waiting();
    const corrected = await (await byRules.desk()).hear("sorry address House 7 hai");
    expect(corrected!.messages[0]).toContain("Address: House 7, Street 2, Gulberg, Lahore");
    expect(corrected!.messages[1]).toContain(ACCOUNTS);
    const byAi = await waiting({ answers: [reading({ address: "House 7", changes: [{ piece: 1, size: "L", quantity: 0, remove: false }] })] });
    expect((await (await byAi.desk()).hear("M ki jagah L kar dein aur address House 7 hai"))!.messages[0]).toMatch(/size L[\s\S]*Address: House 7, Street 2, Gulberg, Lahore/);
    // Lahore stands in the address, and Karachi takes its place.
    await (await byRules.desk()).hear("Lahore nahi Karachi");
    expect(byRules.store.orders[0]!.details).toMatchObject({ address: "House 7, Street 2, Gulberg, Karachi", city: "Karachi" });
  });

  it("asks for all of the address when it has to change and nobody can tell to what", async () => {
    const { store, desk } = await waiting();
    const asks = "Poora address ek dafa dobara likh dein (ghar, gali, area, sheher), taake parcel sahi jagah pohanche.";
    expect(await (await desk()).hear("address change karna hai")).toMatchObject({ messages: [asks], outcome: "order_details" });
    expect((await (await desk()).hear("address galat hai, delivery kab hogi?"))!.rest).toBe("delivery kab hogi?");
    const { desk: withAi } = setup({ store, answers: [reading({ address: "Johar Town" })] });
    expect((await (await withAi()).hear("Johar Town hai"))!.messages).toEqual([asks]);
    expect(store.orders[0]!.details.address).toBe("House 5, Street 2, Gulberg, Lahore");
    expect((await (await desk()).hear("House 9 Street 4 Johar Town Lahore"))!.messages[0]).toContain("Address: House 9 Street 4 Johar Town Lahore\n");
  });

  it("moves no parcel to a city they only ask about", async () => {
    const { store, desk } = await waiting();
    await (await desk()).hear("Karachi bhi bhejte hain?");
    expect(store.orders[0]!.details.city).toBe("Lahore");
  });

  it("asks for the rest of an address, and puts the two together", async () => {
    const { store, desk } = setup();
    await (await desk()).take([M]);
    const part = await (await desk()).hear("Name: Ali Raza\nAddress: House 5");
    expect(part!.messages).toEqual(["Theek hai 👍 Order bhejne ke liye bas ye reh gaya hai:\n• Mukammal address (ghar, gali, area, sheher)"]);
    const whole = await (await desk()).hear("Street 2 Gulberg Lahore");
    expect(whole!.messages[0]).toContain("Naam: Ali Raza\nPhone: 0300 1112223\nAddress: House 5, Street 2 Gulberg Lahore\n");
    expect(store.orders[0]!.details).toMatchObject({ city: "Lahore" });
  });

  it("takes a short address the second time, and has the team check it", async () => {
    const asks = ["Theek hai 👍 Order bhejne ke liye bas ye reh gaya hai:\n• Mukammal address (ghar, gali, area, sheher)"];
    const { store, desk } = setup({ replies: [asks, asks] });
    await (await desk()).take([M]);
    const taken = await (await desk()).hear("Name: Ali Raza\nAddress: Raja Market\nCity: Lahore");
    expect(taken!.messages[1]).toContain(ACCOUNTS);
    expect(taken!.alert!.text).toContain("⚠️ The address looks incomplete. Please ask them for the rest.");
    // Nor is it asked for again, now that they have the account.
    expect((await (await setup({ store }).desk()).hear("2 piece kar dein"))!.messages[1]).toContain(ACCOUNTS);
  });

  it("gives the account to those who would rather pay now than on delivery", async () => {
    for (const text of ["ok I will pay online then, send me the account", "main online pay kar dun ga", "bank transfer kar deta hun"]) {
      const { store, desk } = setup();
      await (await desk()).take([M]);
      await (await desk()).hear("cash on delivery chahiye");
      await (await desk()).hear(DETAILS);
      expect((await (await desk()).hear(text))!.messages[0], text).toContain(ACCOUNTS);
      expect(store.orders[0]!.status).toBe("placed");
    }
    // Before the order went to the team, it is one like any other.
    const early = setup();
    await (await early.desk()).take([M]);
    await (await early.desk()).hear("cash on delivery chahiye");
    await (await early.desk()).hear("acha online payment kar deta hun");
    expect(early.store.orders[0]!.cod).toBe(false);
    expect((await (await early.desk()).hear(DETAILS))!.messages[1]).toContain(ACCOUNTS);
  });

  it("changes what they ask for, and leaves the rest to be answered", async () => {
    const { store, asked, desk } = await waiting({ answers: [reading({ changes: [{ piece: 1, size: "L", quantity: 2, remove: false }], rest: "delivery kitne din mein hogi?" })] });
    const changed = await (await desk()).hear("L kar dein aur 2 bhej dein, delivery kitne din mein hogi?");
    expect(asked).toHaveLength(1);
    expect(store.orders[0]!.lines).toMatchObject([{ size: "L", quantity: 2 }]);
    expect(changed!.messages[0]).toContain("size L (chest 41-43 in) × 2 = Rs 5,000");
    expect(changed!.rest).toBe("delivery kitne din mein hogi?");
  });

  it("changes a size or a number at once when that is all they write", async () => {
    const { store, asked, desk } = await waiting({ answers: [] });
    await (await desk()).hear("L kar dein");
    await (await desk()).hear("2 piece chahiye");
    expect(store.orders[0]!.lines).toMatchObject([{ size: "L", quantity: 2 }]);
    expect(asked).toEqual([]);
  });

  it("swaps the size of the piece that has the one they name, also without the AI", async () => {
    for (const text of ["M ki jagah L kar dein", "M nahi L chahiye", "can I get L instead of M?"]) {
      const { store, asked, desk } = await waiting({ answers: [] });
      expect((await (await desk()).hear(text))!.messages[0], text).toContain("size L (chest 41-43 in) × 1 = Rs 2,500");
      expect(store.orders[0]!.lines, text).toMatchObject([{ size: "L", quantity: 1 }]);
      expect(asked, text).toEqual([]);
    }
    // Two pieces: the one that is an M.
    const two = await waiting();
    await (await two.desk()).take([lineFor(jeans, "32", 1, GUIDE)!]);
    await (await two.desk()).hear("M ki jagah L kar dein");
    expect(two.store.orders[0]!.lines.map(({ size }) => size).sort()).toEqual(["32", "L"]);
    await (await two.desk()).hear("32 ki jagah 34 kar dein");
    expect(two.store.orders[0]!.lines.map(({ size }) => size).sort()).toEqual(["34", "L"]);
    // Nothing of theirs is an S.
    const { store, desk } = await waiting();
    expect(await (await desk()).hear("S ki jagah L kar dein")).toBeNull();
    expect(store.orders[0]!.lines).toMatchObject([{ size: "M" }]);
  });

  it("says which sizes there are when the one they switch to is gone, and knows the answer", async () => {
    const { store, desk } = await waiting();
    const refused = await (await desk()).hear("XXL kar dein");
    expect(refused!.messages).toEqual(["Sorry, *BDG Hoodie* abhi XXL size mein nahi hai. Order #1001 ke liye ye sizes hain: S, M, L, XL. Kaunsa size chahiye?"]);
    expect(store.orders[0]!.lines[0]!.size).toBe("M");
    expect((await (await setup({ store, replies: [refused!.messages] }).desk()).hear("XL"))!.messages[0]).toContain("size XL (chest 44-46 in)");
  });

  it("leaves a size alone when it was asked for something else", async () => {
    const { store } = await waiting();
    const { desk } = setup({ store, replies: [["*Zara Hoodie* bhi achi hai.", "Kaunsa size chahiye?"]] });
    expect(await (await desk()).hear("L")).toBeNull();
    expect(store.orders[0]!.lines[0]!.size).toBe("M");
  });

  it("leaves a size or number alone right after other pieces were shown", async () => {
    const { store } = await waiting();
    const quiet = setup({ store, shownLast: [plainHoodie.id, hoodie.id] });
    expect(await (await quiet.desk()).hear("L")).toBeNull();
    const { asked, desk } = setup({ store, shownLast: [plainHoodie.id], answers: [reading({ rest: "ye L size mein bhej dein" })] });
    expect((await (await desk()).hear("ye L size mein bhej dein"))).toBeNull();
    expect(asked[0]).toContain("OUR LAST MESSAGE SHOWED OTHER PIECES: Zara Hoodie.");
    expect(store.orders[0]!.lines[0]!.size).toBe("M");
  });

  it("adds the same piece in another size, or once more", async () => {
    const extra = (size: string, quantity: number) => reading({ changes: [{ piece: 1, size, quantity, remove: false, extra: true }] });
    const { store, desk } = await waiting({ answers: [extra("L", 1)] });
    await (await desk()).hear("aik L bhi bhej dein");
    expect(store.orders[0]!.lines.map(({ size, quantity }) => `${size} ${quantity}`)).toEqual(["M 1", "L 1"]);
    await (await setup({ store, answers: [extra("", 1)] }).desk()).hear("M wala aik aur");
    expect(store.orders[0]!.lines.map(({ size, quantity }) => `${size} ${quantity}`)).toEqual(["L 1", "M 2"]);
  });

  it("asks nobody to read what is plainly about something else", async () => {
    const { asked, desk } = await waiting({ answers: [] });
    for (const text of ["Assalam o alaikum", "delivery kab tak hogi?", "black hoodie dikhao", "exchange ho sakta hai kya"]) expect(await (await desk()).hear(text), text).toBeNull();
    expect(asked).toEqual([]);
  });

  it("does without the AI when there is no time left for it", async () => {
    const { store } = setup();
    await (await setup({ store }).desk()).take([M]);
    const { asked, desk } = setup({ store, answers: [], timeLeft: () => 1_000 });
    expect((await (await desk()).hear("Ali Raza, House 5 Street 2, Gulberg, Lahore"))!.messages[0]).toContain("*Aap ka order #1001*");
    expect(asked).toEqual([]);
  });

  it("leaves a question to the bot, with a reminder below", async () => {
    const { desk } = setup();
    await (await desk()).take([M]);
    const open = await desk();
    expect(await open.hear("delivery kitne din mein hogi?")).toBeNull();
    expect(open.reminder()).toBe("Aap ke order #1001 ke liye bas ye reh gaya hai:\n• Aap ka naam\n• Mukammal address (ghar, gali, area, sheher)");
    const { store } = await waiting();
    const reminder = async (...replies: string[][]) => (await setup({ store, replies }).desk()).reminder();
    expect(await reminder(["Ji, team bata degi."])).toBe("Aap ke order #1001 ke liye: payment karke screenshot yahan bhej dein.");
    // Not below every single answer.
    expect(await reminder(["Ji hai."], ["Ji, team bata degi.", "Aap ke order #1001 ke liye: payment karke screenshot yahan bhej dein."])).toBeNull();
  });

  it("no longer reminds them after a day", async () => {
    const { store } = await waiting();
    expect((await setup({ store, now: new Date("2026-09-30T16:00:00Z") }).desk()).reminder()).toBeNull();
  });
});

describe("an order the team has already", () => {
  const paid = async (options: Options = {}) => {
    const { store } = await waiting(options);
    const at = (more: Options = {}) => setup({ ...options, ...more, store }).desk();
    await (await at()).hear("", picture);
    return { store, at };
  };

  it("isn't changed or cancelled by the bot: the team hears what they want, in their own words", async () => {
    const { store, at } = await paid();
    const moved = await (await at()).hear("address House 7 kar dein, delivery kab hogi?");
    expect(moved).toMatchObject({ outcome: "order_change_asked", rest: "delivery kab hogi?", alert: { handoff: true, reason: "Wants to change order #1001" } });
    expect(moved!.messages).toEqual(["Theek hai. Order #1001 team ke paas hai, aap ki ye baat team ko bata di hai. Wo isi chat mein aap ko confirm kar degi."]);
    expect(moved!.alert!.text).toContain("✏️ Order #1001: they want to change it");
    expect(moved!.alert!.text).toContain('They wrote: "address House 7 kar dein, delivery kab hogi?"\nThey have sent a payment proof for it: a picture nobody has read yet.');
    // All they wrote stands in it: the question needs no alert of its own.
    expect(moved!.alert!.quotes).toBe(true);
    const off = await (await at()).hear("order cancel kar dein");
    expect(off).toMatchObject({ outcome: "order_cancel_asked", alert: { handoff: true, reason: "Wants to cancel order #1001" } });
    expect(off!.messages[0]).toContain("team ko bata diya hai ke aap order #1001 cancel karna chahte hain.");
    expect(off!.messages[0]).not.toMatch(/refund|wapas/i);
    // Once is enough for the team, and they are answered again.
    const again = await (await at()).hear("cancel kar do");
    expect(again!.messages).toEqual(off!.messages);
    expect(again!.alert).toBeUndefined();
    expect(store.orders[0]).toMatchObject({ status: "placed", details: { address: "House 5, Street 2, Gulberg, Lahore" }, lines: [{ size: "M", quantity: 1 }] });
    expect(store.orders[0]!.internalNote!.split("\n").slice(1)).toEqual(["Wants to change: address House 7 kar dein, delivery kab hogi?", "Wants to cancel: order cancel kar dein"]);
    expect((await at()).about()).toContain("They asked to cancel it: the team has been told");
  });

  it("promises nothing about their money, and calls the team again when nobody answers for hours", async () => {
    const { store, at } = await paid();
    const both = await (await at()).hear("order cancel kar dein, paise kab wapas milenge?");
    expect(both!.messages).toEqual(["Theek hai, team ko bata diya hai ke aap order #1001 cancel karke paise wapas lena chahte hain. Wo isi chat mein aap ko jawab degi."]);
    expect(both!.alert).toMatchObject({ reason: "Wants to cancel order #1001", handoff: true });
    expect(both!.alert!.text).toContain("❌ Order #1001: they want to cancel it and get their money back");
    // The team has heard of both.
    const money = await (await at()).hear("paise wapas kar dein");
    expect(money!.messages[0]).toContain("aap order #1001 ke paise wapas chahte hain. Wo isi chat mein aap ko jawab degi.");
    expect(money!.alert).toBeUndefined();
    const later = await (await at({ now: new Date(NOW.getTime() + 4 * 60 * 60_000) })).hear("paise wapas kar dein");
    expect(later!.alert!.text).toContain("↩️ Order #1001: they want to get their money back");
    expect(later!.alert!.reason).toBe("Wants money back for order #1001");
    expect(isDeskReason(later!.alert!.reason)).toBe(true);
    expect(store.orders[0]!.status).toBe("placed");
  });

  it("asks for all of a new address they haven't written yet", async () => {
    const { at } = await paid();
    const reply = await (await at()).hear("address change karna hai");
    expect(reply!.messages[1]).toBe("Poora address ek dafa dobara likh dein (ghar, gali, area, sheher), taake parcel sahi jagah pohanche.");
    const given = await (await at()).hear("House 9 Street 4 Johar Town Lahore");
    expect(given!.messages).toHaveLength(1);
    expect(given!.alert!.text).toContain('They wrote: "House 9 Street 4 Johar Town Lahore"');
  });

  it("says that the team has it when they write the same address once more, or ask where it is", async () => {
    const { at } = await paid();
    const withTeam = "Order #1001 team ke paas hai. Team payment check karke aap ka order dispatch kar degi aur tracking ID isi chat mein bhej degi.";
    const same = await (await at()).hear(DETAILS);
    expect(same!.messages).toEqual([withTeam]);
    expect(same!.alert).toBeUndefined();
    expect((await at()).waitsFor()).toBe(withTeam);
  });

  it("goes for cash on delivery, too, and says when the team answers while the shop is closed", async () => {
    const { store, desk } = setup();
    await (await desk()).take([M]);
    await (await desk()).hear("cash on delivery chahiye");
    await (await desk()).hear(DETAILS);
    expect((await desk()).waitsFor()).toContain("Cash on delivery ke liye team aap ka order #1001");
    const status: ShopStatus = { open: false, nowLabel: "mon 23:00", hoursLabel: "11am to 10pm", nextOpenLabel: "tomorrow at 11am" };
    const reply = await (await setup({ store, status }).desk()).hear("L kar dein");
    expect(reply!.messages[0]).toMatch(/Shop abhi band hai \(timing 11am to 10pm\), kal 11am ke baad wo isi chat mein aap ko confirm kar degi\.$/);
    expect(reply!.alert!.text).not.toContain("payment screenshot");
  });

  const WITH_TEAM = "Order #1001 team ke paas hai. Team payment check karke aap ka order dispatch kar degi aur tracking ID isi chat mein bhej degi.";
  const ONE_MORE = 'Aik aur chahiye ho to yahan "aik aur order kar dein" likh dein.';

  it("isn't opened a second time when they ask about it again", async () => {
    const { store, at } = await paid();
    for (const text of ["order confirm kar dein", "ye jaldi bhijwa dein", "bdg hoodie jaldi bhijwa dein", "M size wali hi bhijwa dein"]) {
      expect(await (await at({ replies: [[WITH_TEAM]] })).hear(text), text).toMatchObject({ outcome: "order_unchanged", messages: [WITH_TEAM] });
    }
    // What the model or the website's rules make of any other words comes to the same piece in the end.
    expect((await (await at()).take([M]))!.messages).toEqual([`${WITH_TEAM}\n\n${ONE_MORE}`]);
    expect(store.orders).toHaveLength(1);
    // Below a card of it they may well want one more, and are told how.
    expect((await (await at({ shownLast: [hoodie.id], replies: [["*BDG Hoodie*"]] })).hear("order kar dein"))!.messages[0]).toContain(ONE_MORE);
    expect((await (await at()).take([M], { another: true }))!.messages[0]).toContain("*Aap ka order #1002*");
  });

  it("leaves it to the team what is still to be paid", async () => {
    const { store, at } = await paid();
    expect(await (await at()).hear("account number bhej dein")).toMatchObject({ outcome: "order_again_asked", alert: { handoff: true, reason: "Asks again about order #1001" } });
    Object.assign(store.orders[0]!, { cod: true, internalNote: "Wants cash on delivery" });
    const now = new Date(NOW.getTime() + 3 * 24 * 3_600_000);
    const later = await (await at({ now })).hear("account number bhej dein");
    expect(later!.messages.join()).not.toContain("0000-TEST-0000");
    expect(later!.alert!.text).toContain("account number bhej dein");
    // Looking at something else, they are told how to order that.
    expect(await (await at({ now, shownLast: [jeans.id] })).hear("account number bhej dein")).toBeNull();
  });

  it("tells the team where to send their money, however often they asked for it", async () => {
    const { store, at } = await paid();
    await (await at()).hear("cancel kar ke paise wapas karein");
    const again = await (await at()).hear("cancel kar ke paise wapas karein");
    expect(again!.alert).toBeUndefined();
    const account = await (await at()).hear("cancel kar ke paise wapas karein, Easypaisa 0333 7654321");
    expect(account!.alert!.text).toContain("Easypaisa 0333 7654321");
    expect((await (await at()).hear("cancel kar ke paise wapas karein, Easypaisa 0333 7654321"))!.alert).toBeUndefined();
    expect(store.orders).toHaveLength(1);
  });

  it("goes to the team once more when it has written since", async () => {
    const { at } = await paid();
    const hurried = await (await at({ ownerWrote: async () => true })).hear("jaldi bhijwa dein");
    expect(hurried).toMatchObject({ outcome: "order_again_asked", alert: { handoff: true, reason: "Asks again about order #1001" } });
  });

  it("is ordered once more in the words we give them", async () => {
    for (const language of ["en", "roman_ur", "ur"] as const) {
      const { store, at } = await paid({ language });
      const told = (await (await at()).take([M]))!.messages[0]!;
      const words = told.match(/["“]([^"”]+)["”]\D*$/)![1]!;
      const more = await (await at({ replies: [[told]] })).hear(words);
      expect(more!.messages.join("\n"), words).toContain("#1002");
      expect(store.orders.map(({ status, lines }) => `${status} ${lines[0]!.size}`), words).toEqual(["placed M", "draft M"]);
    }
    const { store, at } = await paid();
    await (await at()).hear("L bhi order kar dein");
    expect(store.orders[1]!.lines).toMatchObject([{ size: "L", quantity: 1 }]);
  });

  it("goes to the team with what is new in it", async () => {
    const { store, at } = await paid();
    const soon = await (await at()).hear("kal tak bhijwa dein");
    expect(soon).toMatchObject({ outcome: "order_again_asked", alert: { handoff: true, reason: "Asks again about order #1001" } });
    expect(isDeskReason(soon!.alert!.reason)).toBe(true);
    expect(soon!.messages[0]).toContain("aap ki ye baat team ko bata di hai");
    expect(soon!.alert!.text).toContain("💬 Order #1001: they ask about it again");
    expect(soon!.alert!.text).toContain('They wrote: "kal tak bhijwa dein"');
    // The very same words are no news.
    expect((await (await at()).hear("kal tak bhijwa dein"))!.alert).toBeUndefined();
    const other = await (await at()).take([lineFor(hoodie, "L", 1, GUIDE)!]);
    expect(other).toMatchObject({ outcome: "order_change_asked", alert: { reason: "Wants to change order #1001" } });
    expect(store.orders).toHaveLength(1);
  });

  it("answers what they ask with it", async () => {
    const { at } = await paid();
    expect(await (await at()).hear("order confirm kar dein, aap ki shop kahan hai?")).toMatchObject({ outcome: "order_unchanged", messages: [WITH_TEAM], rest: "aap ki shop kahan hai?" });
    const wedding = await (await at()).hear("jaldi bhijwa dein, meri behan ki shadi hai");
    expect(wedding!.rest).toBeUndefined();
    expect(wedding!.alert!.text).toContain("meri behan ki shadi hai");
  });

  it("tells who asked to cancel it that the team decides, and hears when they take it back", async () => {
    const { at } = await paid();
    const off = await (await at()).hear("order cancel kar dein");
    const wonders = await (await at()).hear("order cancel hua ya nahi?");
    expect(wonders!.messages).toEqual(off!.messages);
    expect([wonders!.alert, wonders!.rest]).toEqual([undefined, undefined]);
    // They may mean the cancellation: the team hears of it.
    expect((await (await at()).hear("confirm kar dein"))!.alert!.text).toContain("they ask about it again");
    const kept = await (await at()).hear("order cancel mat karna");
    expect(kept!.alert).toMatchObject({ reason: "Wants to keep order #1001" });
    expect((await (await at({ replies: [kept!.messages] })).hear("order confirm kar dein"))!.messages).toEqual([WITH_TEAM]);
  });

  it("is over after some days: the piece they name then is for a new one", async () => {
    const { store, at } = await paid();
    const days = (count: number, more: Options = {}) => at({ now: new Date(NOW.getTime() + count * 24 * 60 * 60_000), ...more });
    expect((await (await days(3)).hear("jaldi bhijwa dein"))!.alert!.reason).toBe("Asks again about order #1001");
    expect(await (await days(3)).hear("bdg hoodie order kar dein")).toBeNull();
    expect(await (await days(3, { shownLast: [hoodie.id] })).hear("order kar dein")).toBeNull();
    const desk = await days(3, { shownLast: [hoodie.id] });
    expect((await desk.take([M]))!.messages[0]).toContain("*Aap ka order #1002*");
    expect(store.orders).toHaveLength(2);
  });

  it("leaves what isn't plainly about it to the bot", async () => {
    const { at } = await paid();
    for (const text of ["shukriya", "M", "nahi chahiye", "delivery kab hogi?", "aik cap bhi chahiye", "bdg hoodie L bhi order kar dein"]) expect(await (await at()).hear(text), text).toBeNull();
    // Right after another piece was shown, only what names the order is about it.
    for (const text of ["L kar dein", "order kar dein", "bhej dein", DETAILS]) expect(await (await at({ shownLast: [cap.id] })).hear(text), text).toBeNull();
    expect((await (await at({ shownLast: [cap.id] })).hear("mera order jaldi bhijwa dein"))!.messages).toEqual([WITH_TEAM]);
    // It answers what we asked them last.
    expect(await (await at({ replies: [["Ji, kaunsa color chahiye?"]] })).hear("black wali bhej dein")).toBeNull();
    expect((await (await at({ shownLast: [cap.id] })).hear("order cancel kar dein"))!.outcome).toBe("order_cancel_asked");
  });

  it("is still known for two weeks", async () => {
    const { at } = await paid();
    const days = (count: number) => ({ now: new Date(NOW.getTime() + count * 24 * 60 * 60_000) });
    expect((await at(days(5))).about()).toContain("with the team since 28 September. What became of it after that only the team knows");
    expect((await (await at(days(5))).hear("order cancel kar dein"))!.alert!.reason).toBe("Wants to cancel order #1001");
    // By now a size alone is about what they look at today.
    expect(await (await at(days(5))).hear("L kar dein")).toBeNull();
    expect((await at(days(5))).waitsFor()).toBeNull();
    expect((await at(days(15))).about()).toBeNull();
    expect(await (await at(days(15))).hear("order cancel kar dein")).toBeNull();
  });
});

describe("everything in one message", () => {
  const text = "BDG hoodie L size order kar dein. Ali Raza, House 5 Street 2 Gulberg Lahore 0321 7654321";
  const L = lineFor(hoodie, "L", 1, GUIDE)!;

  it("keeps the address for the order, and gives back what they want", async () => {
    const { asked, desk } = setup({ answers: [reading({ name: "Ali Raza", address: "House 5 Street 2 Gulberg Lahore", city: "Lahore", rest: "BDG hoodie L size order kar dein" })] });
    const open = await desk();
    expect(await open.setAside(text)).toBe("BDG hoodie L size order kar dein");
    expect(asked[0]).toContain("OPEN ORDER:\\nnone yet");
    const taken = await open.take([L]);
    expect(taken!.messages[0]).toContain("Naam: Ali Raza\nPhone: 0321 7654321\nAddress: House 5 Street 2 Gulberg Lahore");
    expect(taken!.messages[1]).toContain(ACCOUNTS);
    expect(taken!.told).toEqual({ name: "Ali Raza", location: "Lahore" });
  });

  it("finds it in an earlier message, when the size was still to be asked", async () => {
    const { desk } = setup({ earlier: ["ji", "Zara hoodie order karna hai\nName: Ali Raza\nAddress: House 5, Street 2, Gulberg, Lahore", "salam"] });
    expect((await (await desk()).take([L]))!.messages[0]).toContain("Address: House 5, Street 2, Gulberg, Lahore");
  });

  it("tells them apart by the sentences without the AI", async () => {
    const { store, desk } = setup();
    const open = await desk();
    expect(await open.setAside(text)).toBe("BDG hoodie L size order kar dein.");
    expect(open.toldParcel).toBe(true);
    await open.take([L]);
    expect(store.orders[0]!.details).toEqual({ name: "Ali Raza", phone: "923217654321", address: "House 5 Street 2 Gulberg Lahore", city: "Lahore", note: null });
  });

  it("takes no words of the order for an address when nobody can tell them apart", async () => {
    const { store, desk } = setup();
    const open = await desk();
    expect(await open.setAside(text.replace(". Ali Raza,", ""))).toBe("BDG hoodie L size order kar dein Gulberg Lahore 0321 7654321");
    expect(open.toldParcel).toBe(false);
    await open.take([L]);
    expect(store.orders[0]!.details).toEqual({ name: null, phone: "923217654321", address: null, city: "Lahore", note: null });
  });
});

describe("cash on delivery named with the order", () => {
  it("goes to the team once the address is known, and a mere question about it doesn't", async () => {
    const { store, desk } = setup();
    const open = await desk();
    expect(await open.setAside("M order kar dein, cash on delivery")).toBe("M order kar dein, cash on delivery");
    await open.take([M]);
    expect(store.orders[0]!.cod).toBe(true);
    expect((await (await desk()).hear(DETAILS))!.outcome).toBe("order_cod");

    const asking = setup();
    const other = await asking.desk();
    await other.setAside("M order kar dein, cash on delivery hai?");
    await other.take([M]);
    expect(asking.store.orders[0]!.cod).toBe(false);
  });
});

describe("a colour nobody recorded", () => {
  it("goes with the order, and the customer and the team both read that it has to be checked", async () => {
    const { store, desk } = setup();
    const opened = await (await desk()).take([M], { colour: "black" });
    expect(opened!.messages[0]).toContain("Colour (black) team bhejne se pehle check karegi.");
    expect(store.orders[0]!.details.note).toBe("Colour: black");
    const answered = await (await desk()).hear(DETAILS);
    expect(answered!.messages[0]).toContain("Colour (black) team bhejne se pehle check karegi.");
    expect(answered!.alert!.text).toContain("⚠️ They want it in black. No colour is recorded for it, please check.");
    const paid = await (await desk()).hear("", picture);
    expect(paid!.alert!.text).toContain("⚠️ They want it in black.");
  });

  it("names the piece it is about when the order has others, and stays when they add a wish", async () => {
    const { store, desk } = setup({ chestAsked: true });
    await (await desk()).take([M], { chest: 40 });
    await (await desk()).take([lineFor(cap, null)!], { colour: "red" });
    expect(store.orders[0]!.details.note).toBe("Chest 40 in; Colour: red (NY Cap)");
    await (await desk()).take([M], { colour: "black" });
    expect(store.orders[0]!.details.note).toBe("Chest 40 in; Colour: red (NY Cap), black (BDG Hoodie)");
    await (await desk()).hear(DETAILS);
    await (await setup({ store, answers: [reading({ note: "shaam ko bhejna" })] }).desk()).hear("shaam ko bhejna");
    expect(store.orders[0]!.details.note).toBe("Chest 40 in; Colour: red (NY Cap), black (BDG Hoodie); shaam ko bhejna");
  });
});

describe("what the bot may say about the order", () => {
  it("follows it from the address to the payment", async () => {
    const { store, desk } = setup();
    expect((await desk()).about()).toBeNull();
    await (await desk()).take([M]);
    expect((await desk()).about()).toBe("order #1001 (BDG Hoodie, size M): not complete, we still need their name, address, city");
    await (await desk()).hear(DETAILS);
    expect((await desk()).about()).toContain("we wait for a screenshot of their payment");
    await (await desk()).hear("", picture);
    expect((await desk()).about()).toContain("In working hours it checks the payment, dispatches the order and sends the tracking ID in this chat");
    // The team may have sent it since.
    expect((await setup({ store, now: new Date("2026-10-02T16:00:00Z") }).desk()).about()).toBe("order #1001 (BDG Hoodie, size M): with the team since 28 September. What became of it after that only the team knows. Its pieces are set aside for them, so the catalog no longer counts them");
    expect((await setup({ store, now: new Date("2026-10-14T16:00:00Z") }).desk()).about()).toBeNull();
  });
});

describe("an order the team has moved on", () => {
  // Paid, and since then `status` in the admin.
  const moved = async (status: SavedOrder["status"], tracking: string | null = null, options: Options = {}) => {
    const { store } = await waiting(options);
    await (await setup({ ...options, store }).desk()).hear("", picture);
    store.move("order-1001", status, tracking);
    return { store, at: (more: Options = {}) => setup({ ...options, ...more, store }).desk() };
  };
  const days = (count: number) => new Date(NOW.getTime() + count * 24 * 60 * 60_000);

  it("is told as it stands, also when the team has done it days ago", async () => {
    const paid = await moved("confirmed");
    expect((await paid.at()).about()).toBe("order #1001 (BDG Hoodie, size M): the team has received their payment. In working hours it dispatches the order and sends the tracking ID in this chat. Its pieces are set aside for them, so the catalog no longer counts them");
    expect((await paid.at({ now: days(5) })).waitsFor()).toBe("Aap ke order #1001 ki payment mil gayi hai, shukriya! ✅\n\nAgle working hours mein dispatch karke tracking ID isi chat mein bhej denge.");
    const sent = await moved("shipped", "TCS 77012345678");
    expect((await sent.at()).about()).toBe("order #1001 (BDG Hoodie, size M): dispatched on 28 September, courier and tracking ID: TCS 77012345678. On which day it arrives isn't known here");
    expect((await sent.at({ now: days(5) })).waitsFor()).toBe("Aap ka order #1001 dispatch ho gaya hai 🚚\nCourier aur tracking ID: TCS 77012345678");
    const there = await moved("delivered", "TCS 77012345678");
    expect((await there.at()).about()).toBe("order #1001 (BDG Hoodie, size M): delivered on 28 September");
    expect((await there.at()).waitsFor()).toBeNull();
    // After two weeks it is no news any more.
    expect((await sent.at({ now: days(15) })).waitsFor()).toBeNull();
    expect((await sent.at({ now: days(15) })).about()).toBeNull();
  });

  it("isn't told a second time to somebody who has just read it: the team knows the rest", async () => {
    const { at } = await moved("shipped", "TCS 77012345678");
    const told = "Aap ka order #1001 dispatch ho gaya hai 🚚\nCourier aur tracking ID: TCS 77012345678";
    expect((await at({ replies: [[told]] })).waitsFor()).toBeNull();
    expect((await at({ replies: [["Ji, hoodie L mein hai."], [told]] })).waitsFor()).toBe(told);
  });

  it("lets a reply repeat the tracking ID, and say of this order alone that it is confirmed", async () => {
    const { at } = await moved("shipped", "TCS 7701-2345678");
    expect((await at()).numbers).toEqual(["1001"]);
    expect((await at()).mayRepeat).toEqual(["1001", "7701", "2345678"]);
    expect((await at()).settled).toBe("1001");
    const { store } = await waiting();
    await (await setup({ store }).desk()).hear("", picture);
    expect((await setup({ store }).desk()).settled).toBeUndefined();
  });

  it("isn't taken once more when they write of it again", async () => {
    for (const [status, says] of [["confirmed", "payment mil gayi hai"], ["shipped", "TCS 77012345678"]] as const) {
      const { store, at } = await moved(status, status === "shipped" ? "TCS 77012345678" : null);
      const again = await (await at({ now: days(4) })).hear("order jaldi bhijwa dein");
      expect(again!.messages.join("\n"), status).toContain(says);
      expect(store.orders).toHaveLength(1);
    }
  });

  it("goes to the team when they want it changed, which knows that it has left", async () => {
    const { at } = await moved("shipped", "TCS 77012345678");
    const change = await (await at()).hear("address House 7 kar dein");
    expect(change!.messages[0]).toContain("Order #1001 dispatch ho chuka hai, aap ki ye baat team ko bata di hai.");
    expect(change!.alert).toMatchObject({ handoff: true, reason: "Wants to change order #1001" });
  });

  it("counts as the team's word: only what the owner writes after it is newer", async () => {
    const { at } = await moved("shipped", "TCS 77012345678", {});
    const asked: string[] = [];
    await at({ ownerWrote: async (since) => (asked.push(since), false), now: days(1) });
    expect(asked).toEqual([NOW.toISOString()]);
    expect((await at({ ownerWrote: async () => true })).waitsFor()).toBeNull();
  });
});

describe("the last piece of a kind", () => {
  const single = [{ ...hoodie, variants: [{ size: "M", normalizedSize: "M", stockQty: 1 }] }, cap];
  // Somebody else's order for it, paid or not.
  const other = async (paid: boolean) => {
    const all = await waiting({ catalog: single, chatId: "923009998877@c.us" });
    if (paid) await (await all.desk()).hear("", picture);
    return all.store;
  };
  // This customer's orders, in a shop where the other one is kept too.
  const mine = async (theirs: Awaited<ReturnType<typeof other>>) => {
    const { store } = await waiting({ catalog: single });
    Object.assign(store.orders[0]!, { id: "order-mine", number: 1002 });
    return Object.assign(store, { others: theirs.orders });
  };

  it("is theirs through to the parcel, though nobody else can buy it any more", async () => {
    const { store, desk } = await waiting({ catalog: single });
    const paid = await (await desk()).hear("", picture);
    expect(paid!.alert!.text).not.toContain("no longer in stock");
    expect(paid!.alert!.text).not.toContain("is taken");
    // One more of it is an order like anybody's.
    const more = await (await setup({ store, catalog: single }).desk()).hear("aik aur order kar dein");
    expect(more?.messages.join("\n") ?? "").not.toContain("#1002");
    expect(store.orders).toHaveLength(1);
  });

  it("isn't billed to a second buyer once the first has paid", async () => {
    const store = await mine(await other(true));
    const gone = await (await setup({ store, catalog: single }).desk()).hear("ok");
    expect(gone).toMatchObject({ outcome: "order_sold_out" });
    expect(gone!.messages.join("\n")).toContain("payment ab na karein");
  });

  it("goes to who paid first when both had the account, and the owner reads it with the second payment", async () => {
    const store = await mine(await other(true));
    const second = await (await setup({ store, catalog: single }).desk()).hear("", picture);
    expect(second!.alert!.text).toContain("⚠️ BDG Hoodie, size M is taken: order #1001 came first.");
    expect(store.orders[0]!.status).toBe("placed");
    // The one who hasn't paid keeps nobody from buying it.
    const free = await mine(await other(false));
    expect((await (await setup({ store: free, catalog: single }).desk()).hear("", picture))!.alert!.text).not.toContain("is taken");
  });
});

describe("their chest", () => {
  it("goes with the order when it comes with the details", async () => {
    const { store, desk } = setup({ chestAsked: true });
    await (await desk()).take([M]);
    const sent = await (await desk()).hear("Name: Ali Raza\nAddress: House 42, Street 2, Gulberg, Lahore\n40");
    expect(sent!.messages[0]).toContain("Address: House 42, Street 2, Gulberg, Lahore\nNote: Chest 40 in");
    expect(sent!.messages[0]).not.toContain("Size chart");
    expect(store.orders[0]!.details.note).toBe("Chest 40 in");
  });

  it("is only noted when it comes later, and points out another size on the chart", async () => {
    const { store, desk } = await waiting({ chestAsked: true });
    const noted = await (await desk()).hear("42");
    expect(noted!.messages).toEqual(["Shukriya! Aap ka chest (42 in) order #1001 ke saath likh liya hai.\n\nSize chart ke hisaab se 42 in chest ke liye L size hai, aur order mein BDG Hoodie ka size M hai. Badalna ho to yahan likh dein."]);
    expect(noted!.alert).toBeUndefined();
    const paid = await (await desk()).hear("", picture);
    expect(paid!.alert!.text).toContain("Note: Chest 42 in");
    expect(paid!.alert!.text).toContain("⚠️ By the size chart a 42 in chest is size L, they ordered M.");
    expect(store.orders[0]!.details.note).toBe("Chest 42 in");
  });

  it("changes the size along with it", async () => {
    const { store, desk } = await waiting({ chestAsked: true });
    const changed = await (await desk()).hear("L, chest 42");
    expect(changed!.messages[0]).toContain("size L (chest 41-43 in)");
    expect(changed!.messages[1]).toContain(ACCOUNTS);
    expect(store.orders[0]).toMatchObject({ lines: [{ size: "L" }], details: { note: "Chest 42 in" } });
  });

  it("is taken from the chat, stays when they add a wish, and isn't asked for with a cap or jeans", async () => {
    const { store, desk } = setup({ chestAsked: true });
    const opened = await (await desk()).take([M], { chest: 40 });
    expect(opened!.messages[0]).not.toContain("exact chest");
    await (await desk()).hear(DETAILS);
    await (await setup({ store, answers: [reading({ note: "shaam ko bhejna" })] }).desk()).hear("shaam ko bhejna");
    expect(store.orders[0]!.details.note).toBe("Chest 40 in; shaam ko bhejna");
    for (const line of [lineFor(cap, null)!, lineFor(jeans, "32", 1, GUIDE)!]) expect((await (await setup().desk()).take([line]))!.messages[0]).not.toContain("chest");
  });

  it("goes along with a question about it", async () => {
    const { desk } = await waiting({ answers: [reading({ rest: "kaunsa size theek rahega?" })] });
    expect((await (await desk()).hear("chest 42 hai, kaunsa size theek rahega?"))!.rest).toBe("chest 42 in, kaunsa size theek rahega?");
  });

  it("is asked for with the total when everything else is known", async () => {
    const { store } = await waiting();
    await (await setup({ store }).desk()).hear("", picture);
    const again = await (await setup({ store }).desk()).take([lineFor(hoodie, "L", 1, GUIDE)!], { another: true });
    expect(again!.messages[0]).toContain("Recommended: apna exact chest bhi inches mein likh dein, sahi fitting ke liye.");
  });

  it("still reaches the team after the payment, once", async () => {
    const { store } = await waiting();
    await (await setup({ store }).desk()).hear("", picture);
    const { desk } = setup({ store, chestAsked: true });
    const late = await (await desk()).hear("42");
    expect(late!.messages).toEqual(["Shukriya! Aap ka chest (42 in) order #1001 ke saath likh liya hai."]);
    expect(late!.alert).toMatchObject({ handoff: false });
    expect(late!.alert!.text).toContain("Note: Chest 42 in");
    expect(late!.alert!.text).toContain("they ordered M.");
    expect(store.orders[0]!.internalNote).toContain("\nTheir chest: 42 in");
    expect(await (await desk()).hear("42")).toBeNull();
    // "42" after a question about something else is no chest for it.
    expect(await (await setup({ store, chestAsked: true, shownLast: [plainHoodie.id] }).desk()).hear("chest 44")).toBeNull();
  });
});

describe("a picture while the order waits for the payment", () => {
  it("places the order and gives the team what the screenshot says", async () => {
    const { store, desk } = await waiting({ answers: [seen({})] });
    const paid = await (await desk()).hear("", picture);
    expect(paid!.messages[0]).toContain("Payment ka screenshot mil gaya, shukriya! 🙏 Order #1001 ab team ke paas hai.");
    expect(paid!.messages[0]).toContain("tracking ID");
    expect(paid!.alert).toMatchObject({ handoff: true, reason: "Payment proof for order #1001" });
    expect(paid!.alert!.text).toContain("The screenshot says: Rs 2,750, completed, to Made Up Shop, 28 Sep 2026, 8:55 PM, ref TX123.");
    expect(paid!.alert!.text).toContain("Please check your account, then write in the admin under Orders how much has arrived");
    expect(paid!.alert!.text).not.toContain("⚠️");
    expect(store.orders[0]).toMatchObject({ status: "placed", cod: false });
    expect(store.orders[0]!.internalNote).toBe("Payment proof, 2026-09-28 21:00: Rs 2,750, completed, to Made Up Shop, 28 Sep 2026, 8:55 PM, ref TX123");
  });

  it("warns the team, not the customer, when the amount is another one or a piece has sold out", async () => {
    const { store } = await waiting();
    const gone = { ...hoodie, variants: hoodie.variants.map((variant) => ({ ...variant, stockQty: 0 })) };
    const { desk } = setup({ store, catalog: [gone], answers: [seen({ amount: 2_000, state: "pending" })] });
    const paid = await (await desk()).hear("", picture);
    expect(paid!.alert!.text).toContain("⚠️ It says Rs 2,000, the order is Rs 2,750.");
    expect(paid!.alert!.text).toContain("⚠️ It says the payment is still pending.");
    expect(paid!.alert!.text).toContain("⚠️ BDG Hoodie, size M is no longer in stock by our records.");
    expect(paid!.messages.join()).not.toMatch(/2,000|pending|stock/);
  });

  it("asks again when the payment failed", async () => {
    const { store, desk } = await waiting({ answers: [seen({ state: "failed" })] });
    const failed = await (await desk()).hear("", picture);
    expect(failed!.messages[0]).toContain("payment fail nazar aa rahi hai");
    // The money may have left their account all the same: the team knows of it, and has nothing to do yet.
    expect(failed!.alert).toMatchObject({ handoff: false });
    expect(failed!.alert!.text).toContain("⚠️ Order #1001: their payment didn't go through");
    expect(store.orders[0]).toMatchObject({ status: "draft", internalNote: expect.stringContaining("Failed payment screenshot, 2026-09-28 21:00: Rs 2,750, failed") });
    // Once is enough.
    expect((await (await setup({ store, answers: [seen({ state: "failed" })] }).desk()).hear("", picture))!.alert).toBeUndefined();
  });

  it("leaves a picture of a garment to the bot, and any picture before the details are in", async () => {
    const { desk } = await waiting({ answers: [seen({ is_payment: false })] });
    expect(await (await desk()).hear("ye hai?", picture)).toBeNull();
    const early = setup({ answers: [] });
    await (await early.desk()).take([M]);
    expect(await (await early.desk()).hear("", picture)).toBeNull();
    expect(early.asked).toEqual([]);
  });

  it("takes the PDF of a payment, and a picture that didn't open, for the team to look at on the phone", async () => {
    const { store, desk } = await waiting({ answers: [] });
    const paid = await (await desk()).hear("", undefined, "document");
    expect(store.orders[0]!.internalNote).toBe("Payment proof, 2026-09-28 21:00: a file the bot can't open");
    expect(paid!.messages[0]).toContain("Payment ki file mil gayi, shukriya! 🙏 Order #1001 ab team ke paas hai.");
    expect(paid!.alert).toMatchObject({ handoff: true, reason: "Payment proof for order #1001" });
    expect(paid!.alert!.text).toContain("They sent a file, such as a PDF, which the bot can't open. Please check that it is a payment.\nIt is only in the chat on the bot's phone.");
    expect(store.orders[0]!.status).toBe("placed");
    // Once it is placed, a file may be anything: the team is asked to look at it as at any other.
    expect(await (await desk()).hear("", undefined, "document")).toBeNull();
    const other = await waiting();
    const photo = await (await other.desk()).hear("", undefined, "photo");
    expect(photo!.messages[0]).toContain("Payment ka screenshot mil gaya");
    expect(photo!.alert!.text).toContain("Their picture didn't open here. Please check that it is a payment.\nIt is only in the chat on the bot's phone.");
  });

  it("takes any picture for it when nobody can look, and says so to the team", async () => {
    const { store, desk } = await waiting();
    const paid = await (await desk()).hear("ye lein", picture);
    expect(paid!.alert!.text).toContain("The bot couldn't look at the picture. Please check that it is a payment.");
    expect(paid!.alert!.text).toContain('They wrote: "ye lein"');
    expect(store.orders[0]!.internalNote).toBe('Payment proof, 2026-09-28 21:00: a picture nobody has read yet ("ye lein")');
  });

  it("tells the team even when the order can't be saved", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { store, desk } = await waiting({ answers: [seen({})] });
    const open = await desk();
    store.down = true;
    const paid = await open.hear("", picture);
    expect(paid!.messages[0]).toContain("mil gaya");
    expect(paid!.alert!.text).toContain("⚠️ The order couldn't be saved. Please note it down.");
    quiet.mockRestore();
  });

  it("passes on another screenshot for an order that was just paid", async () => {
    const { store } = await waiting();
    await (await setup({ store, answers: [seen({ amount: 2_000 })] }).desk()).hear("", picture);
    const second = await (await setup({ store, answers: [seen({ amount: 750, reference: "TX124" })] }).desk()).hear("", picture);
    expect(second!.messages).toEqual(["Ye bhi mil gaya, shukriya! Team isay order #1001 ke saath dekh legi."]);
    expect(second!.alert!.text).toContain("💰 Another payment proof for order #1001");
    expect(second!.alert!.reason).toBe("Payment proof for order #1001");
    expect(store.orders[0]!.internalNote!.split("\n")).toHaveLength(2);
    expect(await (await setup({ store, answers: [seen({ is_payment: false })] }).desk()).hear("", picture)).toBeNull();
  });
});
