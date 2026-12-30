import { describe, expect, it } from "vitest";
import { bot, said } from "../agent/test-chat";
import { productOrderText, readOrders } from "../storefront/chat";
import { withDetailsNamed, withoutPrivate, withoutTheirDetails } from "./history";
import { NO_DETAILS } from "./order";
import { orderOpening } from "./texts";

const texts = (...args: Parameters<typeof withoutTheirDetails>) => withoutTheirDetails(...args).map(({ text }) => text);
const opening = orderOpening([], ["name", "address", "city"], "roman_ur");

describe("withoutTheirDetails", () => {
  it("leaves only the chest of what they answered to the request for their address", () => {
    const rows = [said("L kar dein"), bot(opening), bot("Aur kuch?"), said("Ali Raza, House 42, Block M, Gulberg, Lahore\n40"), said("0300 1112223"), bot("Shukriya"), said("M hai?")];
    expect(texts(rows)).toEqual(["L kar dein", opening, "Aur kuch?", "chest 40 in", "", "Shukriya", "M hai?"]);
  });

  it("takes out the name they gave, however they wrote it, and the codes of an address anywhere", () => {
    const known = [{ ...NO_DETAILS, name: "M. Usman", address: "Dera Malik, near mosque" }];
    expect(texts([said("m usman hoon main"), said("dera malik near mosque, L bhej dein"), said("Block L mein delivery hai?")], known).map((text) => text!.trim())).toEqual(["hoon main", ", L bhej dein", "mein delivery hai?"]);
  });

  it("leaves an order from the website readable", () => {
    const order = productOrderText({ name: "Color Block M Hoodie", color: "Grey", sku: "BDG01", href: "/product/bdg01", pricePkr: 2_500 }, { label: "L", value: "L", fits: "chest 41-43 in" }, "https://shop.example", 42);
    const [read] = texts([said(order)]);
    expect(readOrders(read!)).toEqual(readOrders(order));
    expect(readOrders(read!).orders).toEqual([{ code: "BDG01", size: "L", unsure: false, chest: 42 }]);
  });

  it("keeps the rest as it is, also a message without words", () => {
    const rows = [said("BDG hoodie M"), { ...said(""), text: null }];
    expect(withoutTheirDetails(rows).map(({ id }) => id)).toEqual(rows.map(({ id }) => id));
    expect(texts(rows)).toEqual(["BDG hoodie M", null]);
  });
});

describe("withDetailsNamed", () => {
  it("tells the model that the details came, not what they are", () => {
    const rows = [said("L kar dein"), bot(opening), said("Ali Raza, House 42, Block M, Gulberg, Lahore\n40"), bot("Shukriya"), said("House 5 wali shop kahan hai?")];
    expect(withDetailsNamed(rows).map(({ text }) => text)).toEqual(["L kar dein", opening, "[their name and address for the parcel], chest 40 in", "Shukriya", "House 5 wali shop kahan hai?"]);
  });
});

describe("withoutPrivate", () => {
  const DETAILS = "[their name and address for the parcel]";
  it.each([
    ["House 9 Street 4 Johar Town Lahore bhejna hai", "[address] bhejna hai"],
    ["bhai 2 hoodies L mein House 5 Street 5 Gulberg Lahore bhej dein", "bhai 2 hoodies L mein [address] bhej dein"],
    ["Mohalla Islampura near Jamia Masjid Sialkot bhej dena", "[address] bhej dena"],
    ["dera malik near mosque pe bhej dein", "[address] pe bhej dein"],
    ["black hoodie size L chahiye, house number 5 gali 3 mohalla islampura sialkot", `${DETAILS}, black hoodie size L chahiye,`],
    ["Ali Raza, House 5 Street 2 Gulberg Lahore. Delivery kab tak hogi?", `${DETAILS}, Delivery kab tak hogi?`],
    ["Name: Ali Raza\nAddress: House 5 Street 2 Lahore\nPhone: 0300 1234567", DETAILS],
    ["mera number 0300-1234567 hai, call kar lein", "mera number [phone number] hai, call kar lein"],
    ["mera account Meezan 0123-0456789-01 se bheja hai", "mera account Meezan [account number] se bheja hai"],
  ])("names what is private, and keeps the rest: %s", (text, read) => expect(withoutPrivate(text, [{ ...NO_DETAILS, address: "Dera Malik, near mosque" }])).toBe(read));

  it.each([
    "Lahore mein delivery hai?",
    "aap ki shop Lahore mein hai na",
    "House 5 wali shop kahan hai?",
    "shop 5 pe aa jaun ga",
    "flat 20% discount de dein",
    "ye 1500 h 2 chahiye",
    "code 1000234567 wali shirt dikhao",
  ])("leaves the talk of the shop alone: %s", (text) => expect(withoutPrivate(text)).toBe(text));

  it("leaves nothing of an answer to our request for the address but what they ask with it", () => {
    expect(withoutPrivate("Ali Raza House 5 Street 2 Gulberg Lahore", [], true)).toBe(DETAILS);
    expect(withoutPrivate("Ali Raza, House 5 Street 2 Lahore. Delivery kab tak hogi?", [], true)).toBe(`${DETAILS}, Delivery kab tak hogi?`);
    expect(withoutPrivate("delivery kab tak hogi?", [], true)).toBe("delivery kab tak hogi?");
  });
});
