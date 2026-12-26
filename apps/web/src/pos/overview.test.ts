import { describe, expect, it } from "vitest";
import { DEFAULT_SHOP_SETTINGS, shopStatus } from "../shop/settings";
import { isQuiet, missedWhileOpen, parsePosParams } from "./overview";

describe("isQuiet", () => {
  const now = Date.parse("2026-12-26T12:00:00Z");
  it.each([
    ["just now", "2026-12-26T12:00:00Z", false],
    ["two missed reports", "2026-12-26T11:48:00Z", false],
    ["exactly the limit", "2026-12-26T11:45:00Z", false],
    ["a second past it", "2026-12-26T11:44:59Z", true],
    ["since yesterday, as Postgres writes it", "2026-12-25T17:00:00.123456+05:00", true],
    ["the database's clock is ahead", "2026-12-26T12:00:09Z", false],
  ])("%s", (_, heardAt, quiet) => expect(isQuiet(heardAt, now)).toBe(quiet));
});

describe("missedWhileOpen", () => {
  // Open from 11 to 22 in Pakistan, closed on Sundays. 26 December 2026 is a Saturday.
  const shop = { ...DEFAULT_SHOP_SETTINGS, openHour: 11, closeHour: 22, closedDays: ["sun" as const] };
  const missed = (heard: string, now: string) => missedWhileOpen(`2026-12-${heard}:00+05:00`, (at) => shopStatus(shop, at).open, Date.parse(`2026-12-${now}:00+05:00`));
  it.each([
    ["at noon, a report 10 minutes ago", "26T11:50", "26T12:00", false],
    ["at noon, 20 minutes ago", "26T11:40", "26T12:00", true],
    ["in the evening, off since closing time", "26T22:03", "26T23:30", false],
    ["in the evening, off since noon", "26T12:00", "26T23:30", true],
    ["the shop just opened, its PC isn't on yet", "25T22:03", "26T11:10", false],
    ["half an hour later it still isn't", "25T22:03", "26T11:40", true],
    ["on the closed day", "26T22:03", "27T20:00", false],
    ["the day after it, in the morning", "26T22:03", "28T10:59", false],
    ["the day after it, at noon", "26T22:03", "28T12:00", true],
    ["for weeks, on the closed day", "01T12:00", "27T20:00", true],
  ])("%s", (_, heard, now, expected) => expect(missed(heard, now)).toBe(expected));
  it("without the shop's hours, any silence counts", () => expect(missedWhileOpen("2026-12-26T20:00:00Z", () => true, Date.parse("2026-12-26T20:16:00Z"))).toBe(true));
});

describe("parsePosParams", () => {
  it("reads the list and the page from the address", () => expect(parsePosParams({ list: "price", page: "3" })).toEqual({ list: "price", page: 3 }));
  it("falls back to the first list when it can't", () => {
    expect(parsePosParams({})).toEqual({ list: "new", page: 1 });
    expect(parsePosParams({ list: "toString", page: "-1" })).toEqual({ list: "new", page: 1 });
    expect(parsePosParams({ list: ["stock", "price"], page: "x" })).toEqual({ list: "new", page: 1 });
  });
});
