import { describe, expect, it } from "vitest";
import { apartFromDetails, holdsDetails, mobilesIn, readDetails, splitChest, withoutAddressCodes } from "./details";

describe("apartFromDetails", () => {
  it.each([
    ["Ali Raza, House 5 Street 2 Gulberg Lahore. delivery kitne din mein hogi?", "Ali Raza, House 5 Street 2 Gulberg Lahore.", "delivery kitne din mein hogi?"],
    ["Ali Raza, House 5 Street 2 Gulberg Lahore, delivery kab tak hogi", "Ali Raza, House 5 Street 2 Gulberg Lahore,", "delivery kab tak hogi"],
    ["L size order kar dein. Ali Raza, House no. 5, St. 2, Gulberg, Lahore, 0300 1234567", "Ali Raza, House no. 5, St. 2, Gulberg, Lahore, 0300 1234567", "L size order kar dein."],
    ["Name: Ali Raza\nAddress: House 5, Street 2, Lahore\nSize: L\nQuantity: 2", "Name: Ali Raza\nAddress: House 5, Street 2, Lahore", "Size: L\nQuantity: 2"],
    ["Name: Ali Raza\nFather name: Raza\nAddress: House 5, Street 2, Lahore\nArticle: BDG01", "Name: Ali Raza\nFather name: Raza\nAddress: House 5, Street 2, Lahore", "Article: BDG01"],
    ["Name: Ali Raza\nAddress: House 5, Street 2, Lahore\nExchange ho sakta hai kya?", "Name: Ali Raza\nAddress: House 5, Street 2, Lahore", "Exchange ho sakta hai kya?"],
  ])("%s", (text, details, rest) => expect(apartFromDetails(text)).toEqual({ details, rest }));

  it.each(["Ali Raza, House 5 Street 2 Gulberg Lahore", "delivery kab tak hogi?", "mujhe L size chahiye, black wala, House 5 Street 2 Lahore", "Lahore House 5 mein delivery kab hogi?", "Ali Raza, House 5 Street 2 Lahore, jaldi bhej dein, kab tak?"])(
    "is left to the AI, or needs none: %s",
    (text) => expect(apartFromDetails(text)).toBeNull(),
  );
});
import type { Missing } from "./order";

const ALL: Missing[] = ["name", "address", "city"];
const read = (text: string, asked = ALL) => {
  const { told, sure } = readDetails(text, asked);
  return { told, sure };
};

describe("readDetails", () => {
  it("reads labelled details, whichever way the labels are written", () => {
    const told = { name: "Ali Raza", phone: "923001234567", address: "House 5, Street 2, Gulberg, Lahore", city: "Lahore" };
    expect(read("Name: Ali Raza\nAddress: House 5, Street 2, Gulberg, Lahore\nPhone: 0300 1234567")).toEqual({ told, sure: true });
    expect(read("Name: Ali Raza, Address: House 5, Street 2, Gulberg, Lahore, Phone: 0300-1234567")).toEqual({ told, sure: true });
    expect(read("*Naam* - Ali Raza\n*Pata* - House 5, Street 2, Gulberg, Lahore\n*Number* - +92 300 1234567")).toEqual({ told, sure: true });
    expect(read("mera naam Ali Raza hai aur address House 5, Street 2, Gulberg, Lahore hai phone 03001234567")).toEqual({ told, sure: true });
    expect(read("Name:\nAli Raza\nAddress:\nHouse 5, Street 2\nGulberg, Lahore\n0300 1234567")).toEqual({ told, sure: true });
  });

  it("reads Urdu", () => {
    expect(read("نام: علی رضا\nپتہ: مکان ۵، گلی ۲، گلبرگ، لاہور\nفون: ۰۳۰۰۱۲۳۴۵۶۷")).toEqual({
      told: { name: "علی رضا", phone: "923001234567", address: "مکان 5، گلی 2، گلبرگ، لاہور", city: "Lahore" },
      sure: true,
    });
  });

  it("finds the parts of an unlabelled answer, but leaves it to the AI to be sure", () => {
    expect(read("Ali Raza, House 5 Street 2, Gulberg, Lahore, 0300 1234567")).toEqual({
      told: { name: "Ali Raza", phone: "923001234567", address: "House 5 Street 2, Gulberg, Lahore", city: "Lahore" },
      sure: false,
    });
    expect(read("Ali Raza, House 5 Street 2, Gulberg").told).toEqual({ name: "Ali Raza", address: "House 5 Street 2, Gulberg" });
    expect(read("Ali Raza\nHouse 5 street 2 gulberg lahore")).toMatchObject({ told: { name: "Ali Raza", address: "House 5 street 2 gulberg lahore", city: "Lahore" }, sure: false });
  });

  it("is sure of a phone number or a city by itself", () => {
    expect(read("0321-7654321")).toEqual({ told: { phone: "923217654321" }, sure: true });
    expect(read("ji Lahore")).toEqual({ told: { city: "Lahore" }, sure: true });
  });

  it("takes no address too short to bring a parcel to", () => {
    expect(read("address: Lahore").told).toEqual({ city: "Lahore" });
    expect(read("Address: DHA").told).toEqual({});
  });

  it("leaves everything that isn't a detail to the AI", () => {
    for (const text of ["black hoodie", "number 2 wali", "pata nahi", "kitne din mein ayega?", "ok", "M size kar dein", "Black hoodie bhi add kar dein"]) {
      const { told, sure } = read(text);
      expect({ text, told, sure }).toEqual({ text, told: {}, sure: false });
    }
    expect(read("Address: House 5, Street 2, Lahore\nName: Ali\nkitne din mein ayega?").sure).toBe(false);
    expect(read("Name: Ali\nAddress: House 5, Street 2, Lahore\nshaam ko bhejna").sure).toBe(false);
  });

  it("ends an address where the order begins", () => {
    const told = { name: "Ali Raza", address: "House 5, Street 2, Gulberg, Lahore", city: "Lahore" };
    for (const below of ["Quantity: 2", "Size: L", "Colour: black", "Payment: COD", "Cash on delivery", "Article: BDG01", "Qty 2"]) expect({ below, ...read(`Name: Ali Raza\nAddress: House 5, Street 2, Gulberg, Lahore\n${below}`) }).toEqual({ below, told, sure: false });
    for (const below of ["Province: Punjab", "Postal code: 54000", "Father name: Raza Ahmed", "Sender name: Sana", "Email: a@b.pk"]) expect({ below, ...read(`Name: Ali Raza\nAddress: House 5, Street 2, Gulberg, Lahore\n${below}`) }).toEqual({ below, told, sure: true });
  });

  it("takes the parcel's own name and number, nobody else's", () => {
    expect(read("Father name: Raza Ahmed\nFather number: 0333 7654321\nName: Ali Raza\nPhone: 0300 1234567").told).toEqual({ name: "Ali Raza", phone: "923001234567" });
    expect(read("Receiver name: Fatima\nSender name: Ali").told).toEqual({ name: "Fatima" });
    expect(read("Name: same as before\nAddress: House 5, Street 2, Lahore").told).toEqual({ address: "House 5, Street 2, Lahore", city: "Lahore" });
  });

  it("puts an address together from its parts", () => {
    expect(read("Name: Ali Raza\nHouse no: 5\nStreet: 2\nArea: Gulberg\nCity: Lahore")).toEqual({ told: { name: "Ali Raza", address: "House no 5, Street 2, Area Gulberg", city: "Lahore" }, sure: true });
    expect(read("Name: Ali Raza\nAddress: House 5, Street 2, Gulberg, Lahore\nNear: Jamia Masjid").told.address).toBe("House 5, Street 2, Gulberg, Lahore, Near Jamia Masjid");
    expect(read("naam ali raza pata house 5 street 2 gulberg lahore number 03001234567")).toEqual({ told: { name: "ali raza", phone: "923001234567", address: "house 5 street 2 gulberg lahore", city: "Lahore" }, sure: true });
  });

  it("asks for the city where a road is only named after one", () => {
    expect(read("Name: Ali Raza\nAddress: House 12, Street 4, Samanabad, Multan Road").told).toEqual({ name: "Ali Raza", address: "House 12, Street 4, Samanabad, Multan Road" });
    expect(read("Name: Ali Raza\nAddress: House 12, Samanabad, Multan Road, Lahore").told.city).toBe("Lahore");
  });

  it("leaves out how they say that it changes, or comes later", () => {
    expect(read("address change kar dein: House 12, Street 4, Samanabad, Lahore").told.address).toBe("House 12, Street 4, Samanabad, Lahore");
    expect(read("Address: New Garden Town, Block A, Lahore").told.address).toBe("New Garden Town, Block A, Lahore");
    expect(read("Name: Ali Raza\nAddress: ghar ka address baad mein bata dun ga")).toEqual({ told: { name: "Ali Raza" }, sure: false });
  });

  it("doesn't take a housing scheme for a label", () => {
    expect(read("City Housing Scheme, Block C, House 9, Gujranwala").told).toEqual({ address: "City Housing Scheme, Block C, House 9, Gujranwala", city: "Gujranwala" });
  });
});

describe("holdsDetails", () => {
  it("knows a message with an address, a number or a name in it", () => {
    for (const text of [
      "L size order kar dein, Ali Raza, House 5 Street 2 Gulberg Lahore", "0300 1234567", "Name: Ali", "model town lahore mein bhej dein", "House 5 Street 2 Lahore bhejna hai, kab tak mil jayega?", "مکان 5، گلی 2",
    ]) {
      expect(holdsDetails(text), text).toBe(true);
    }
  });

  it("isn't misled by a question, a price or a size", () => {
    for (const text of ["Lahore mein delivery hai?", "shop kahan hai Lahore mein", "black hoodie 3500 tak", "L size kar dein", "shop number 5 kahan hai?", "2 hoodies chahiye", "Lahore"]) expect(holdsDetails(text), text).toBe(false);
  });
});

describe("splitChest", () => {
  it("takes their chest out of the details, and leaves the lines as they were", () => {
    expect(splitChest("Ali Raza\nHouse 42, Street 5, Lahore\nchest 42", true)).toEqual({ chest: 42, text: "Ali Raza\nHouse 42, Street 5, Lahore" });
    expect(splitChest("Ali Raza, chest 42.5 inch, House 5 Street 2, Lahore", true)).toEqual({ chest: 42.5, text: "Ali Raza, House 5 Street 2, Lahore" });
    expect(splitChest("L, chest 42", true)).toEqual({ chest: 42, text: "L" });
    expect(splitChest("Mera seena 104 cm hai", false)).toEqual({ chest: 41, text: "" });
  });

  it("takes a number alone for it only on its own line, after we asked", () => {
    expect(splitChest("Ali Raza\n42\nLahore", true)).toEqual({ chest: 42, text: "Ali Raza\nLahore" });
    expect(splitChest("Ali Raza, 42 inch, Lahore", true)).toEqual({ chest: 42, text: "Ali Raza, Lahore" });
    for (const [text, asked] of [["42", false], ["House 42, Street 5", true], ["Ali, 42, Lahore", true], ["0300 1234567", true], ["2", true]] as const) expect(splitChest(text, asked), text).toEqual({ text });
  });
});

describe("withoutAddressCodes", () => {
  it("leaves no letter of an address that reads like a size", () => {
    expect(withoutAddressCodes("House 34-L, Block M, Phase 5, S Block").replace(/[\s,]+/g, " ").trim()).toBe("");
    for (const text of ["L size kar dein", "mujhe M chahiye", "chest 42", "flat price kya hai"]) expect(withoutAddressCodes(text).trim(), text).toBe(text);
  });
});

describe("mobilesIn", () => {
  it("finds Pakistani mobile numbers however they are written", () => {
    expect(mobilesIn("0300-1234567 ya +92 321 7654321, 0092 333 1112223")).toEqual(["923001234567", "923217654321", "923331112223"]);
    expect(mobilesIn("042 35761234, Rs 3,500, order 1001")).toEqual([]);
  });
});
