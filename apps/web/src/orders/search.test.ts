import { describe, expect, it } from "vitest";
import { nameFilter, parseOrderParams, searchFilter } from "./search";

const BY_WORDS = (text: string) => ["customer_name", "city", "tracking_number"].map((column) => `${column}.ilike."*${text}*"`).join(",");

describe("parseOrderParams", () => {
  it("opens with what is new, whatever the address says", () => {
    expect(parseOrderParams({})).toEqual({ tab: "new", q: "", page: 1 });
    expect(parseOrderParams({ tab: "send", q: "  Ayesha ", page: "3" })).toEqual({ tab: "send", q: "Ayesha", page: 3 });
    expect(parseOrderParams({ tab: ["send"], q: ["a", "b"], page: "-1" })).toEqual({ tab: "new", q: "", page: 1 });
  });
});

describe("searchFilter", () => {
  it("finds an order by its number", () => {
    expect(searchFilter("#1018")).toBe("order_number.eq.1018");
    expect(searchFilter("1018")).toBe(`order_number.eq.1018,phone.ilike."*1018*",${BY_WORDS("1018")}`);
    expect(searchFilter("12")).toBe(`order_number.eq.12,${BY_WORDS("12")}`);
  });

  it("finds a phone number however it's written", () => {
    for (const written of ["0300 1112223", "+92 300 1112223", "923001112223", "(0300) 111-2223", "0300-1112223"]) {
      const digits = searchFilter(written)!.match(/phone\.ilike\."\*(\d+)\*"/)![1]!;
      expect("923001112223", written).toContain(digits);
    }
    // Too long for an order number.
    expect(searchFilter("923001112223")).not.toContain("order_number");
  });

  it("finds a name, a city or a tracking ID", () => {
    expect(searchFilter("Ayesha  Khan")).toBe(BY_WORDS("Ayesha Khan"));
    expect(searchFilter("TCS-12")).toBe(BY_WORDS("TCS-12"));
  });

  it("finds the orders of those who are called so in WhatsApp", () => {
    expect(nameFilter(" Ayesha ")).toBe('customer_name.ilike."*Ayesha*",display_name.ilike."*Ayesha*"');
    expect(nameFilter("🌸")).toContain('display_name.ilike."*🌸*"');
    for (const other of ["", "1018", "#1018", "#x", "+92 300 1112223", "(0300) 111-2223", "%*"]) expect(nameFilter(other), other).toBeNull();
    expect(searchFilter("Ayesha", ["c1", "c2"])).toBe(`${BY_WORDS("Ayesha")},contact_id.in.(c1,c2)`);
  });

  it("can't be used to write a filter of one's own", () => {
    expect(searchFilter('x",status.eq.draft),(*%\\')).toBe(BY_WORDS("x status.eq.draft"));
    for (const nothing of ["", "  ", "%*", '","', "#"]) expect(searchFilter(nothing) ?? "").not.toMatch(/\*\*|order_number/);
    expect(searchFilter("%*")).toBeNull();
    expect(searchFilter("#")).toBeNull();
    expect(nameFilter('x",id.eq.1),(*%\\')).toBe('customer_name.ilike."*x id.eq.1*",display_name.ilike."*x id.eq.1*"');
  });
});
