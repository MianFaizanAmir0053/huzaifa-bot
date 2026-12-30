import { describe, expect, it } from "vitest";
import { ORDER_CSV_COLUMNS, ordersCsv } from "./csv";
import { proofLine, receivedLine } from "./notes";
import { adminOrder, at, CAP, HOODIE } from "./test-order";

describe("ordersCsv", () => {
  it("writes an order on one line, in the shop's words and times", () => {
    const order = adminOrder({ status: "shipped", lines: [HOODIE, CAP], shippedAt: at("20:00"), tracking: "TCS 123", internalNote: `${proofLine(null, "screenshot", "", new Date(at("16:00")))}\nRang check kiya` });
    const [head, row, ...rest] = ordersCsv([order]).replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    expect(head!.split(",")).toHaveLength(ORDER_CSV_COLUMNS.length);
    expect(rest).toEqual([]);
    expect(row).toContain("1001,On the way,2026-09-28 20:50,2026-09-28 21:00,,2026-09-29 01:00,,,Ayesha Khan,");
    expect(row).toContain('"BDG Hoodie (L), 2 × NY Cap",4100,250,4350,Bank transfer,,0,TCS 123');
    expect(row!.endsWith("Rang check kiya")).toBe(true);
  });

  it("says what has arrived and what the courier collects", () => {
    const cash = adminOrder({ cod: true });
    expect(ordersCsv([cash])).toContain(",2750,Cash on delivery,,2750,");
    expect(ordersCsv([{ ...cash, internalNote: receivedLine(500, new Date(at("16:00"))) }])).toContain(",2750,Cash on delivery,500,2250,");
  });

  it("can't be made to run a formula by what a customer writes", () => {
    const order = adminOrder({ customer: "=HYPERLINK(1)", details: { name: "x", phone: null, address: "+1+1", city: "@SUM", note: "-2" } });
    const csv = ordersCsv([order]);
    for (const words of ["=HYPERLINK(1)", "+1+1", "@SUM", "-2"]) expect(csv).toContain(`'${words}`);
  });
});
