import { describe, expect, it } from "vitest";
import { influencerPeriod } from "./period";

// 5 December 2026, 2:00 am in Pakistan.
const NOW = new Date("2026-12-04T21:00:00Z");

describe("influencerPeriod", () => {
  it("defaults to the last 30 days", () => {
    const period = influencerPeriod({}, NOW);
    expect(period.key).toBe("30");
    expect(period.to!.toISOString()).toBe("2026-12-05T19:00:00.000Z");
    expect(period.from!.toISOString()).toBe("2026-11-05T19:00:00.000Z");
  });

  it("covers this month in Pakistan time, even just after midnight", () => {
    const period = influencerPeriod({ period: "month" }, NOW);
    expect(period.from!.toISOString()).toBe("2026-11-30T19:00:00.000Z");
    expect(period.to!.toISOString()).toBe("2026-12-31T19:00:00.000Z");
    expect(period.label).toBe("December 2026");
    expect([period.fromDay, period.toDay]).toEqual(["2026-12-01", "2026-12-05"]);
  });

  it("covers last month, across a new year too", () => {
    const period = influencerPeriod({ period: "last-month" }, new Date("2027-01-10T08:00:00Z"));
    expect(period.from!.toISOString()).toBe("2026-11-30T19:00:00.000Z");
    expect(period.to!.toISOString()).toBe("2026-12-31T19:00:00.000Z");
    expect(period.label).toBe("December 2026");
    expect([period.fromDay, period.toDay]).toEqual(["2026-12-01", "2026-12-31"]);
  });

  it("has no limits for all time", () => {
    const period = influencerPeriod({ period: "all" }, NOW);
    expect([period.from, period.to]).toEqual([null, null]);
  });

  it("takes chosen days, and ignores dates that don't parse", () => {
    const custom = influencerPeriod({ from: "2026-11-01", to: "2026-11-15" }, NOW);
    expect(custom.key).toBe("custom");
    expect(custom.from!.toISOString()).toBe("2026-10-31T19:00:00.000Z");
    expect(custom.to!.toISOString()).toBe("2026-11-15T19:00:00.000Z");
    expect(influencerPeriod({ from: "soon", to: "later" }, NOW).key).toBe("30");
  });
});
