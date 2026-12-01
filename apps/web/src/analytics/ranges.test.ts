import { describe, expect, it } from "vitest";
import { bucketDays, change, compactRs, niceScale, parseRange, type DailyPoint } from "./ranges";

// 2 December 2026, 01:30 in Pakistan (still 1 December in UTC).
const NOW = new Date("2026-12-01T20:30:00Z");

describe("report ranges", () => {
  it("counts Pakistan days up to and including today", () => {
    const range = parseRange({ range: "7" }, NOW);
    expect([range.fromDay, range.toDay, range.days]).toEqual(["2026-11-26", "2026-12-02", 7]);
    expect(range.from.toISOString()).toBe("2026-11-25T19:00:00.000Z");
    expect(range.previous.to).toEqual(range.from);
  });

  it("takes custom days in either order and never runs past today", () => {
    expect(parseRange({ from: "2026-11-10", to: "2026-11-01" }, NOW)).toMatchObject({ key: "custom", fromDay: "2026-11-01", toDay: "2026-11-10", days: 10 });
    expect(parseRange({ from: "2026-11-30", to: "2027-05-01" }, NOW)).toMatchObject({ toDay: "2026-12-02", days: 3 });
    expect(parseRange({ from: "2027-01-01", to: "2027-05-01" }, NOW)).toMatchObject({ fromDay: "2026-12-02", toDay: "2026-12-02", days: 1 });
    expect(parseRange({ from: "1990-01-01", to: "2026-12-01" }, NOW).days).toBeLessThanOrEqual(731);
  });

  it("falls back to 30 days for nonsense", () => {
    expect(parseRange({ from: "2026-02-31", to: "x" }, NOW)).toMatchObject({ key: "30", days: 30 });
    expect(parseRange({ range: "999" }, NOW).key).toBe("30");
  });
});

describe("charts", () => {
  const days = (count: number): DailyPoint[] =>
    Array.from({ length: count }, (_, index) => ({ day: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10), orders: 1, web: 10, whatsapp: 5, visitors: 2 }));

  it("uses days for short periods and whole weeks for long ones, losing nothing", () => {
    expect(bucketDays(days(30))).toMatchObject({ unit: "day" });
    const { unit, buckets } = bucketDays(days(90));
    expect(unit).toBe("week");
    expect(buckets.reduce((sum, bucket) => sum + bucket.web, 0)).toBe(900);
    expect(buckets.reduce((sum, bucket) => sum + bucket.orders, 0)).toBe(90);
    expect(buckets.at(-1)!.orders).toBe(7);
  });

  it("picks round axis steps that cover the data", () => {
    for (const max of [1, 3, 7, 99, 1_234, 102_345]) {
      const { top, ticks } = niceScale(max);
      expect(top).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeLessThanOrEqual(6);
      expect(ticks[0]).toBe(0);
    }
    expect(niceScale(0).top).toBe(1);
  });

  it("compares periods and shortens rupees the local way", () => {
    expect([change(150, 100), change(50, 100), change(5, 0)]).toEqual([50, -50, null]);
    expect([compactRs(900), compactRs(50_000), compactRs(150_000), compactRs(25_000_000)]).toEqual(["900", "50k", "1.5 lac", "2.5 cr"]);
  });
});
