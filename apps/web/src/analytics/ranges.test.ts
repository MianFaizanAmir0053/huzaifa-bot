import { describe, expect, it } from "vitest";
import { bucketDays, change, compactRs, niceScale, parseRange, shortDay, trendText, type DailyPoint } from "./ranges";

// 2 December 2026, 01:30 in Pakistan (still 1 December in UTC).
const NOW = new Date("2026-12-01T20:30:00Z");

describe("report ranges", () => {
  it("counts Pakistan days up to and including today", () => {
    const range = parseRange({ range: "7" }, NOW);
    expect([range.fromDay, range.toDay, range.today, range.days]).toEqual(["2026-11-26", "2026-12-02", "2026-12-02", 7]);
    expect(range.from.toISOString()).toBe("2026-11-25T19:00:00.000Z");
    expect(range.previous.to).toEqual(range.from);
    expect(range.previous.from.toISOString()).toBe("2026-11-18T19:00:00.000Z");
  });

  it("takes custom days in either order and never runs past today", () => {
    expect(parseRange({ from: "2026-11-10", to: "2026-11-01" }, NOW)).toMatchObject({ key: "custom", fromDay: "2026-11-01", toDay: "2026-11-10", days: 10 });
    expect(parseRange({ from: "2026-11-30", to: "2027-05-01" }, NOW)).toMatchObject({ toDay: "2026-12-02", days: 3 });
    expect(parseRange({ from: "2027-01-01", to: "2027-05-01" }, NOW)).toMatchObject({ fromDay: "2026-12-02", toDay: "2026-12-02", days: 1 });
    expect(parseRange({ from: "1990-01-01", to: "2026-12-01" }, NOW).days).toBeLessThanOrEqual(731);
  });

  it("falls back to 30 days for nonsense", () => {
    expect(parseRange({ from: "2026-02-31", to: "x" }, NOW)).toMatchObject({ key: "30", days: 30 });
    for (const range of ["999", "toString", "", ["7", "90"], undefined]) expect(parseRange({ range }, NOW).key).toBe("30");
  });

  it("names its days, with the year when it isn't this one", () => {
    expect(parseRange({ range: "7" }, NOW).label).toBe("26 Nov to 2 Dec");
    expect(parseRange({ from: "2026-11-30", to: "2026-11-30" }, NOW).label).toBe("30 Nov");
    expect(parseRange({ range: "365" }, NOW).label).toBe("3 Dec 2025 to 2 Dec 2026");
    // Shortly after midnight in Pakistan it is already the next day there.
    expect(shortDay(new Date("2026-11-30T20:00:00Z"), NOW)).toBe("1 Dec");
    expect(shortDay(new Date("2025-12-30T08:00:00Z"), NOW)).toBe("30 Dec 2025");
  });
});

describe("charts", () => {
  const days = (count: number): DailyPoint[] =>
    Array.from({ length: count }, (_, index) => ({ day: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10), orders: 1, sales: 10 }));

  it("uses days for short periods and whole weeks for long ones, losing nothing", () => {
    expect(bucketDays(days(30))).toMatchObject({ unit: "day" });
    const { unit, buckets } = bucketDays(days(90));
    expect(unit).toBe("week");
    expect(buckets.reduce((sum, bucket) => sum + bucket.sales, 0)).toBe(900);
    expect(buckets.reduce((sum, bucket) => sum + bucket.orders, 0)).toBe(90);
    expect(buckets.at(-1)!.orders).toBe(7);
    // 90 days are 12 weeks and the 6 days before them.
    expect(buckets.map(({ label, short }) => [label, short]).slice(0, 2)).toEqual([
      ["1 Jan to 6 Jan", "1 Jan"],
      ["7 Jan to 13 Jan", "7 Jan"],
    ]);
  });

  it("picks round axis steps that cover the data", () => {
    for (const max of [1, 3, 7, 99, 1_234, 102_345]) {
      const { top, ticks } = niceScale(max);
      expect(top).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeLessThanOrEqual(6);
      expect(ticks[0]).toBe(0);
      expect(ticks.at(-1)).toBe(top);
    }
    expect(niceScale(0).top).toBe(1);
  });

  it("compares periods and shortens rupees the local way", () => {
    expect([change(150, 100), change(50, 100), change(5, 0)]).toEqual([50, -50, null]);
    expect([compactRs(900), compactRs(50_000), compactRs(150_000), compactRs(25_000_000)]).toEqual(["900", "50k", "1.5 lac", "2.5 cr"]);
  });

  it("says in words how a number compares", () => {
    expect(trendText(112, 100)).toBe("Up 12% on the period before");
    expect(trendText(50, 100)).toBe("Down 50% on the period before");
    expect(trendText(0, 4)).toBe("Down 100% on the period before");
    expect(trendText(100, 100)).toBe("Same as the period before");
    expect(trendText(0, 0)).toBe("Same as the period before");
    expect(trendText(1_001, 1_000)).toBe("About the same as the period before");
    expect(trendText(3, 0)).toBe("None in the period before");
  });
});
