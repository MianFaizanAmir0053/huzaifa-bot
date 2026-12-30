import { describe, expect, it } from "vitest";
import { acceptButton, howPaid, rupeesFrom, whatFollows, type Money } from "./money";

const money = (more: Partial<Money> = {}): Money => ({ total: 2_750, plusDelivery: false, before: 0, expected: 2_750, confirmed: false, ...more });

describe("rupeesFrom", () => {
  it("reads an amount however it's written", () => {
    for (const text of ["2750", " 2,750 ", "Rs 2,750", "rs.2750", "PKR 2750", "2750/-", "Rs. 2,750/-", "2750.00", "2 750", "2750 rs"]) expect(rupeesFrom(text), text).toBe(2_750);
    expect([rupeesFrom("0"), rupeesFrom("Rs 0"), rupeesFrom("500")]).toEqual([0, 0, 500]);
  });

  it("takes nothing else for one", () => {
    for (const text of ["", "  ", "Rs", "-500", "2k", "2750 + 250", "sab aa gaya", "1e3", "123456789"]) expect(rupeesFrom(text), text).toBeNull();
  });
});

describe("what follows from what has arrived", () => {
  it("says what the courier collects", () => {
    expect(whatFollows(0, money())).toBe("The courier collects all of it: Rs 2,750.");
    expect(whatFollows(500, money())).toBe("The courier collects the other Rs 2,250.");
    expect(whatFollows(500, money({ plusDelivery: true }))).toBe("The courier collects the other Rs 2,250 plus delivery.");
    expect(whatFollows(2_750, money())).toBe("That is all of it: the courier collects nothing.");
    expect(whatFollows(3_000, money())).toBe("That is Rs 250 more than the order costs. The courier collects nothing.");
    expect(whatFollows(null, money())).toContain("0 if nothing has arrived");
    expect([0, 500, 2_750, 3_000].map((received) => howPaid(received, 2_750))).toEqual(["none", "part", "all", "all"]);
  });

  it("names the button after what it does", () => {
    expect([null, 0, 500, 2_750].map((received) => acceptButton(received, money()))).toEqual(["Payment received", "Confirm order", "Payment received", "Payment received"]);
    // The team has taken the order already.
    expect([null, 0, 500, 2_750].map((received) => acceptButton(received, money({ before: 500, confirmed: true })))).toEqual(["Save", "Save", "Save", "Payment received"]);
  });
});
