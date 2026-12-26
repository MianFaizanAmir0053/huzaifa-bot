import { expect, it } from "vitest";
import { timeAgo } from "./time-ago";

const now = Date.parse("2026-12-26T12:00:00Z");

it.each([
  ["2026-12-26T12:00:05Z", "just now"],
  ["2026-12-26T11:59:40Z", "just now"],
  ["2026-12-26T11:58:00Z", "2 min ago"],
  ["2026-12-26T11:00:00Z", "1 h ago"],
  ["2026-12-25T12:00:00Z", "24 h ago"],
  ["2026-12-24T12:00:00Z", "2 days ago"],
])("%s is %s", (iso, words) => expect(timeAgo(iso, now)).toBe(words));
