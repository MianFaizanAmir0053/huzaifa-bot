import { describe, expect, it } from "vitest";
import { corrected, isWhole, onTopOf, saysKnown } from "./address";

const WAS = "House 5 Street 2 Gulberg Lahore";

describe("corrected", () => {
  it.each([
    ["House 7", "House 7 Street 2 Gulberg Lahore"],
    ["house no 7 hai 5 nahi", "house no 7 Street 2 Gulberg Lahore"],
    ["House 5 nahi House 7 hai", "House 7 Street 2 Gulberg Lahore"],
    ["St# 3", "House 5 St# 3 Gulberg Lahore"],
    ["House 7 Street 9", "House 7 Street 9 Gulberg Lahore"],
    ["House 7, Gulberg", "House 7 Street 2 Gulberg Lahore"],
    ["House 7 yaar", "House 7 Street 2 Gulberg Lahore"],
  ])("changes the part they name, and keeps the rest: %s", (said, address) => expect(corrected(WAS, said)).toBe(address));

  it.each([
    ["2nd floor", "2nd floor, House 5 Street 2 Gulberg Lahore"],
    ["Block C", "House 5 Street 2 Gulberg Lahore, Block C"],
    ["near Jamia Masjid", "House 5 Street 2 Gulberg Lahore, near Jamia Masjid"],
    ["Jamia Masjid ke paas hai", "House 5 Street 2 Gulberg Lahore, Jamia Masjid ke paas"],
    ["House 7 near KFC", "House 7 Street 2 Gulberg Lahore, near KFC"],
  ])("adds what it didn't say yet: %s", (said, address) => expect(corrected(WAS, said)).toBe(address));

  it.each(["House 7 Johar Town", "House 9, Block B, Clifton, Karachi", "Shop 12 Liberty Market", "Village Kot Addu, Tehsil Muzaffargarh, Zila Multan", "House 5 Street 2 Gulberg 3 Lahore"])(
    "takes another address as it is: %s",
    (said) => expect(corrected(WAS, said)).toBe(said),
  );

  it.each(["Johar Town", "7 hai", "area Johar Town hai Gulberg nahi"])("can't place: %s", (said) => expect(corrected(WAS, said)).toBeNull());

  it("knows a block by either way of writing it, and Urdu", () => {
    expect(corrected("Flat 12, B Block, Clifton, Karachi", "Block D")).toBe("Flat 12, Block D, Clifton, Karachi");
    expect(corrected("H# 12, St# 4, Sector G-9/1, Islamabad", "sector G-9/4")).toBe("H# 12, St# 4, sector G-9/4, Islamabad");
    expect(corrected("مکان 5 گلی 2 گلبرگ لاہور", "مکان 7 ہے")).toBe("مکان 7 گلی 2 گلبرگ لاہور");
  });

  it("puts together an address that comes in parts", () => {
    expect(corrected("House 5", "Street 2 Gulberg Lahore")).toBe("House 5, Street 2 Gulberg Lahore");
    expect(corrected("House 5 Street 2", "Gulberg")).toBe("House 5, Street 2, Gulberg");
    expect(corrected("Johar Town", "House 5 Street 2")).toBe("House 5, Street 2, Johar Town");
  });
});

describe("isWhole", () => {
  it.each(["House 5 Gulberg", "House 5, Street 2, Sector G-9/1, Islamabad", "123 A Model Town", "12-B Gulberg", "Chak 45 JB", "Village Kot Addu", "Main bazar Kot Radha Kishan", "مکان 5 گلی 2 گلبرگ"])("%s", (address) => expect(isWhole(address)).toBe(true));
  it.each(["House 5", "House 5 Street 2, Lahore", "Gulberg", "Johar Town Lahore", "near Jamia Masjid"])("not %s", (address) => expect(isWhole(address)).toBe(false));
});

describe("onTopOf", () => {
  const before = { address: WAS, city: "Lahore" };
  it("moves the parcel to the city they name, also inside the address", () => {
    expect(onTopOf(before, { city: "Karachi" }).told).toEqual({ city: "Karachi", address: "House 5 Street 2 Gulberg, Karachi" });
    expect(onTopOf(before, { address: "House 7 Street 9 Johar Town Karachi" }).told).toEqual({ city: "Karachi", address: "House 7 Street 9 Johar Town Karachi" });
    expect(onTopOf({ address: "Lahore Road, Sheikhupura", city: "Sheikhupura" }, { city: "Lahore" }).told.address).toBe("Lahore Road, Lahore");
  });

  it("changes nothing by a part nobody can place, and says so", () => {
    expect(onTopOf(before, { address: "Johar Town", name: "Ali" })).toEqual({ told: { name: "Ali" }, unclear: true });
    expect(onTopOf(before, { phone: "923001234567" })).toEqual({ told: { phone: "923001234567" }, unclear: false });
    expect(onTopOf({ address: null, city: null }, { address: "House 7" })).toEqual({ told: { address: "House 7" }, unclear: false });
  });
});

describe("saysKnown", () => {
  const order = { name: "Ali Raza", phone: "923001234567", address: "House 5, Street 2, Gulberg, Lahore", city: "Lahore" };
  it.each([
    "Ali Raza, House 5, Street 2, Gulberg, Lahore, 0300 1234567",
    "Name: Ali Raza\nPhone: 0300-1234567\nAddress: House 5, Street 2, Gulberg\nCity: Lahore",
    "House 5 Street 2",
    "mera naam Ali Raza hai",
    "0300 1234567",
  ])("knows what the order has already: %s", (text) => expect(saysKnown(text, order)).toBe(true));

  it.each(["House 2 Street 5 Gulberg Lahore", "House 5 Street 3 Gulberg Lahore", "House 2 Gulberg", "0300 7654321", "Ali Raza, House 7", "Lahore nahi Karachi", "House 5, Street 2, size L", "5", "ok", ""])(
    "takes nothing new for it: %s",
    (text) => expect(saysKnown(text, order)).toBe(false),
  );
});
