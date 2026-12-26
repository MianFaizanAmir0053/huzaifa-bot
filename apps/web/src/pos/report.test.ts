import { describe, expect, it } from "vitest";
import { MAX_POS_ITEMS, parsePosReport } from "./report";

const now = new Date("2026-12-26T10:00:00.000Z");
const shirt = { code: "HZ602", name: "Linen shirt", category: "Shirts", quantity: 3, retailPrice: 2990, discountedPrice: 2240 };
const parse = (items: unknown, readAt: unknown = "2026-12-26T14:59:58.1234567+05:00") => parsePosReport({ readAt, items }, now);

describe("the till's report", () => {
  it("takes the till's numbers as they are, with codes in capitals", () => {
    expect(parse([{ ...shirt, code: " hz602 " }, { code: "SB7", quantity: -2 }])).toEqual({
      ok: true,
      report: {
        readAt: "2026-12-26T09:59:58.123Z",
        items: [shirt, { code: "SB7", name: "", category: null, quantity: -2, retailPrice: null, discountedPrice: null }],
      },
      refused: [],
    });
  });

  it("takes an empty report: the shop PC is there and nothing changed", () => {
    expect(parse([])).toEqual({ ok: true, report: { readAt: "2026-12-26T09:59:58.123Z", items: [] }, refused: [] });
  });

  it("refuses odd items by themselves and says which", () => {
    const result = parse([{ ...shirt, code: "" }, { ...shirt, code: "SB2", quantity: "3" }, { code: "SB3" }, null, { ...shirt, code: "X".repeat(65) }, { ...shirt, code: "SB4", retailPrice: 1e12 }, shirt]);
    expect(result).toMatchObject({ ok: true, report: { items: [shirt] } });
    expect(result.ok && result.refused.map((item) => [item.code, item.reason.split(":")[0]])).toEqual([
      [null, "code"],
      ["SB2", "quantity"],
      ["SB3", "quantity"],
      [null, expect.any(String)],
      ["X".repeat(64), "code"],
      ["SB4", "retailPrice"],
    ]);
  });

  it("takes a code once and lists its second row", () => {
    const result = parse([shirt, { ...shirt, code: "hz602", quantity: 9 }]);
    expect(result).toMatchObject({ ok: true, report: { items: [{ code: "HZ602", quantity: 3 }] }, refused: [{ code: "HZ602" }] });
    expect(result.ok && result.report.items).toHaveLength(1);
  });

  it("cleans names the database could not store", () => {
    const result = parse([{ ...shirt, name: "Blue\u0000 shirt\r\n\ud83d", category: " " }]);
    expect(result).toMatchObject({ ok: true, report: { items: [{ name: "Blue shirt \ufffd", category: null }] } });
  });

  it("refuses a report without a sure time, and one that is too long", () => {
    expect(parse([shirt], undefined as unknown).ok).toBe(true);
    for (const readAt of [null, "", "26/12/2026 15:00", "2026-12-26T15:00:00"]) expect(parse([shirt], readAt).ok).toBe(false);
    expect(parse(Array.from({ length: MAX_POS_ITEMS }, (_, index) => ({ ...shirt, code: `C${index}` }))).ok).toBe(true);
    expect(parse(Array.from({ length: MAX_POS_ITEMS + 1 }, () => shirt)).ok).toBe(false);
    for (const payload of [null, [], "text", { items: [shirt] }, { readAt: "2026-12-26T10:00:00Z", items: "all" }]) expect(parsePosReport(payload, now).ok).toBe(false);
  });

  it("refuses a reading from the future, which would block every right one after it", () => {
    expect(parse([shirt], "2026-12-26T10:04:00Z").ok).toBe(true);
    expect(parse([shirt], "2026-12-26T10:06:00Z")).toEqual({ ok: false, error: expect.stringContaining("clock") });
  });
});
