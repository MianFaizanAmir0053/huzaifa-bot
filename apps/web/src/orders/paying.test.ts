import { describe, expect, it } from "vitest";
import { lacksScreenshot, notYetPaid, onlyDone, saysDone, saysPaid, seesPayment, showsPayment, withoutPaid, withoutPayers, withoutShops } from "./paying";

describe("what they write about a payment", () => {
  it.each([
    "payment kar di hai", "payment kardi", "payment krdi hai", "payment done", "payment sent", "paid", "Paid bhai", "i have paid", "already paid", "paise bhej diye", "paise bhej diye hain",
    "bhej diye hain", "send kar diye paise", "transfer kar diye", "transfer kar diya hai", "payment ho gayi", "payment hogai hai", "paise transfer ho gaye", "amount transfer kar di",
    "2750 bhej diye hain", "easypaisa kar diya", "jazzcash kar diya hai", "online kar diye", "paisa kat gaya", "paise cut gaye", "account se cut gaye", "paise account se cut gaye hain",
    "paise deduct ho gaye", "amount deducted", "i sent the money", "money sent", "I have transferred the amount", "payment bhej di", "پیسے بھیج دیے", "پیمنٹ کر دی", "ادائیگی کر دی ہے", "رقم بھیج دی",
    "payment kar chuka hoon", "main payment kar chuki hun", "pay kar diya", "pay kardia", "payment ki hai", "kal payment ki thi", "payment ho chuki hai", "maine payment ki hai",
    "payment kar di hai aur delivery kab tak hogi?", "payment kar di hai screenshot nahi aa raha", "payment mil gayi?", "paise mil gaye?", "payment received?", "payment check kar li?",
    "payment aa gayi kya", "bhai paise bhej diye hain 2750, ab bhej dein parcel", "payment kar di thi, ab order cancel kar dein aur paise wapas bhej dein", "500 advance bhej diya hai baqi COD",
    "bhai paise kat gaye hain, ab kya karun?", "main ne 0312 9876543 se 2750 bhej diye hain", "0345 1234567 par paise bhej diye hain", "did you get my payment?", "Rs 2,750 bhej diye",
    "payment check ho gayi?", "payment kar di hai check karein",
  ])("%s: they have paid", (text) => expect(saysPaid(text)).toBe(true));

  it.each([
    "payment kar dun?", "payment kar dun ga", "payment kal kar dunga", "payment kaise karni hai", "paise bhej dun ga", "payment kar raha hun", "payment nahi ho rahi", "payment nahi hui",
    "payment abhi nahi ki", "abhi payment nahi kar sakta", "payment kar di jaye?", "agar payment kar di to kab aayega?", "payment ke baad kitne din?", "payment karne ke baad screenshot bhejun?",
    "paid delivery hai?", "delivery free hai ya paid?", "delivery paid hai", "payment kar dein ge", "payment kar dete hain", "aap ne parcel bhej diya hai?", "parcel bhej diya",
    "address bhej diya hai", "order kar diya hai", "ok", "account number bhej dein", "kitne paise bhejne hain", "payment kab karni hai", "payment kis account mein karni hai", "cash on delivery",
    "delivery kab tak?", "refund chahiye", "paise wapas kar dein", "payment ho gayi to kitne din lagenge?", "payment ke liye account bhej dein", "mujhe L size bhej dein", "2 hoodies bhej dein",
    "pic bhej di hai", "payment online hogi?", "payment kar deta hun", "abhi bhejta hun", "paise kam kar dein", "price kam kar di hai?", "order cancel kar dein", "bdg hoodie L order kar dein",
    "Ali Raza, House 5, Street 2, Gulberg, Lahore, 0300 1234567", "size change kar di jiye", "payment screenshot kahan bhejna hai?",
  ])("%s: no payment", (text) => expect(saysPaid(text)).toBe(false));

  it.each([
    "payment kar di hai, TID 12345678901", "TID 12345678901", "Trx ID 28123456789. Rs. 2,750.00 has been successfully sent to HUZAIFA TEST 03451234567 on 28-09-2026 at 21:03. Fee Rs. 0.00.",
    "You have sent Rs 2750 to HUZAIFA TEST (03451234567) via Easypaisa. TID: 12345678901", "2750 transferred to 03451234567, TID 12345678901",
    "You have sent Rs. 2,750.00 to HUZAIFA TEST 03451234567 via Easypaisa", "transaction id\n12345678901", "ref no FT26283X9921", "PKR 2,750.00 debited from A/C **1234 to TEST SHOP",
    "Transaction ID: 039281",
  ])("%s: as good as a screenshot", (text) => expect(showsPayment(text)).toBe(true));

  it.each([
    "payment kar di hai", "I have sent Rs 2750 via easypaisa", "tracking id 77012345678", "Rs 2750 sent", "main ne Rs 2750 easypaisa se transfer kar diye hain", "mera order id 1001 hai",
    "0300 1234567", "Ali Raza, House 5, Street 2, Gulberg, Lahore, 0300 1234567", "transaction id kya hoti hai", "ref 1001",
  ])("%s: only words", (text) => expect(showsPayment(text)).toBe(false));

  it("tells what is still to come from what is done", () => {
    for (const text of ["payment kar dun ga", "abhi payment nahi ki", "kal bhejta hun", "agar payment kar di to kab aayega?"]) expect(notYetPaid(text), text).toBe(true);
    for (const text of ["payment kar di hai", "paise bhej diye"]) expect(notYetPaid(text), text).toBe(false);
  });

  it("knows an answer to our request for the payment", () => {
    for (const text of ["kar di hai", "bhej diye", "ho gayi", "sent", "ji kar diya hai"]) expect([saysDone(text), onlyDone(text)], text).toEqual([true, false]);
    for (const text of ["done", "ok done"]) expect(onlyDone(text), text).toBe(true);
    for (const text of ["ok", "theek hai", "kar dun ga", "bhej raha hun", "ho gayi?", "order kar diya hai"]) expect(saysDone(text), text).toBe(false);
  });

  it("knows a reply that has seen one in a picture", () => {
    for (const reply of ["Shukriya! Ye payment ka screenshot lag raha hai, team check kar legi.", "Thanks, got your payment screenshot!", "پیمنٹ کا سکرین شاٹ مل گیا۔"]) expect(seesPayment(reply), reply).toBe(true);
    for (const reply of ["Payment ka screenshot yahan bhej dein.", "Payment karke screenshot bhej dein", "Please send your payment screenshot here", "Ji, ye BDG Hoodie hai."]) expect(seesPayment(reply), reply).toBe(false);
  });

  it("knows when there is no screenshot", () => {
    for (const text of ["screenshot nahi aa raha", "ss nahi bhej sakta", "I can't send a screenshot", "no screenshot"]) expect(lacksScreenshot(text), text).toBe(true);
    for (const text of ["screenshot bhej diya hai", "screenshot bhej dun?"]) expect(lacksScreenshot(text), text).toBe(false);
  });
});

describe("what else stands in it", () => {
  it.each([
    ["payment kar di hai", ""],
    ["payment kar di hai, check karke bata dein", ""],
    ["paise bhej diye hain, ab order confirm kar dein", ""],
    ["payment kar di hai screenshot nahi aa raha", ""],
    ["payment kar di hai aur delivery kab tak hogi?", "delivery kab tak hogi?"],
    ["payment kar di hai, address House 7 kar dein", "address House 7 kar dein"],
    ["payment kar di hai, TID 12345678901, exchange ho sakta hai?", "exchange ho sakta hai?"],
    ["payment kar di hai, aik ny cap bhi order kar dein", "aik ny cap bhi order kar dein"],
    ["payment kar di hai\nYou have sent Rs 2,750 to MADE UP SHOP 03451234567 via Easypaisa. TID: 12345678901", ""],
  ])("%s", (text, left) => expect(withoutPaid(text)).toBe(left));

  it("is never the number of a wallet for the parcel", () => {
    expect(withoutPayers("main ne 0312 9876543 se 2750 bhej diye hain")).not.toContain("0312");
    expect(withoutPayers("payment kar di hai, parcel ke liye phone 0321 7654321 likh dein")).toContain("0321 7654321");
    expect(withoutShops("0345 1234567 ye easypaisa hai?", "Easypaisa: 0345-1234567")).not.toContain("0345");
    expect(withoutShops("0300 1234567 mera number hai", "Easypaisa: 0345-1234567")).toContain("0300 1234567");
    expect(withoutShops("0300 1234567 mera number hai", "Test Bank 0000-TEST-0000")).toContain("0300 1234567");
  });
});
