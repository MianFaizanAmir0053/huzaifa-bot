import { describe, expect, it } from "vitest";
import { DEFAULT_SHOP_SETTINGS } from "../shop/settings";
import { answerShopTopics, shopTopicsIn, unknownShopInfo } from "./shop-topics";

const filled = {
  ...DEFAULT_SHOP_SETTINGS,
  address: "Shop 12, Liberty Market, Lahore",
  delivery: "All over Pakistan in 3-5 working days.",
  payment: "Cash on delivery.",
  returns: "Exchange within 7 days.",
  deliveryFeePkr: 250,
};

describe("shopTopicsIn", () => {
  it.each([
    ["Delivery charges kitne hain Lahore ke liye?", ["delivery"]],
    ["Kya cash on delivery hai?", ["payment"]],
    ["cash on delivery hai? delivery kitne din mein?", ["delivery", "payment"]],
    ["Can I return or exchange if the size is wrong?", ["returns"]],
    ["wapas kar sakte hain?", ["returns"]],
    ["I want my money back", ["returns"]],
    ["paise mujhe wapas milenge?", ["returns"]],
    ["Where is your shop located?", ["address"]],
    ["shop kahan hai?", ["address"]],
    ["دکان کہاں ہے؟", ["address"]],
    ["ڈیلیوری کتنے دن میں ہوگی؟", ["delivery"]],
  ])("%s", (text, topics) => expect(shopTopicsIn(text)).toEqual(topics));

  it.each(["Armani Exchange t shirt dikhao", "ye wapas dikhao", "mera address House 12, Lahore hai", "red hoodie hai?", "black jacket L", "salam"])("not about the shop: %s", (text) =>
    expect(shopTopicsIn(text)).toEqual([]),
  );
});

describe("what the shop has filled in", () => {
  it("answers in the owner's own words, with the charge", () => {
    expect(answerShopTopics(["delivery"], { ...filled, delivery: "3-5 din, charges Rs 250." }, "Rs 250").known).toEqual(["3-5 din, charges Rs 250."]);
    expect(answerShopTopics(["delivery", "returns"], filled, "Rs 250")).toEqual({ known: ["All over Pakistan in 3-5 working days.\nDelivery charge: Rs 250.", "Exchange within 7 days."], unknown: [] });
  });

  it("leaves what's empty to the team", () => {
    expect(answerShopTopics(["delivery", "payment", "address"], { ...DEFAULT_SHOP_SETTINGS, payment: "Cash on delivery." }, "")).toEqual({ known: ["Cash on delivery."], unknown: ["delivery", "address"] });
    // What the bot offers, unless the owner's own words say it.
    const terms = (payment: string) => answerShopTopics(["payment"], { ...DEFAULT_SHOP_SETTINGS, payment }, "", "", "COD is fine.");
    expect(terms("")).toEqual({ known: ["COD is fine."], unknown: [] });
    expect(terms("Bank transfer.")).toEqual({ known: ["Bank transfer.\nCOD is fine."], unknown: [] });
    expect(terms("Cash on delivery.")).toEqual({ known: ["Cash on delivery."], unknown: [] });
  });

  it("doesn't answer how many days with the charge alone", () => {
    const onlyCharge = { ...DEFAULT_SHOP_SETTINGS, deliveryFeePkr: 250 };
    const answer = (text: string, shop = onlyCharge) => answerShopTopics(shopTopicsIn(text), shop, "Rs 250", text);
    expect(answer("delivery kitne din mein hogi?")).toEqual({ known: [], unknown: ["delivery"] });
    expect(answer("delivery charges kitne hain aur kitne din lagenge?")).toEqual({ known: ["Delivery charge: Rs 250."], unknown: ["delivery"] });
    expect(answer("delivery kitne ki hai?")).toEqual({ known: ["Delivery charge: Rs 250."], unknown: [] });
    expect(answer("delivery kitne din mein hogi?", filled).unknown).toEqual([]);
  });

  it("names every gap for the model, and none once all is filled in", () => {
    expect(unknownShopInfo(DEFAULT_SHOP_SETTINGS)).toHaveLength(5);
    expect(unknownShopInfo(filled)).toEqual([]);
  });
});
