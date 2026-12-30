import { expect, it } from "vitest";
import { moment, timeAgo } from "./time-ago";

const now = Date.parse("2026-12-26T12:00:00Z");

it.each([
  ["2026-12-26T12:00:05Z", "just now"],
  ["2026-12-26T11:59:40Z", "just now"],
  ["2026-12-26T11:58:00Z", "2 min ago"],
  ["2026-12-26T11:00:00Z", "1 h ago"],
  ["2026-12-25T12:00:00Z", "24 h ago"],
  ["2026-12-24T12:00:00Z", "2 days ago"],
])("%s is %s", (iso, words) => expect(timeAgo(iso, now)).toBe(words));

// In Pakistan it may be the next day already, or the next year.
it.each([
  ["2026-12-26T12:05:00Z", "26 Dec, 5:05 pm"],
  ["2026-06-08T19:30:00Z", "9 Jun, 12:30 am"],
  ["2025-12-31T18:59:00Z", "31 Dec 2025, 11:59 pm"],
  ["2025-12-31T19:01:00Z", "1 Jan, 12:01 am"],
])("%s was on %s", (iso, words) => expect(moment(iso, new Date(now))).toBe(words));
