import { describe, expect, it } from "vitest";
import { byDay, clockOf, dayOf, deliveryNote, groupOf, isBotOn } from "./status";

const open = { accepted_at: null, resolved_at: null };
const taken = { accepted_at: "2027-01-01T10:00:00Z", resolved_at: null };
const done = { accepted_at: null, resolved_at: "2027-01-01T10:00:00Z" };

describe("groupOf", () => {
  it("leaves a chat to the bot while the bot answers", () => {
    expect(groupOf({ state: "bot_active", handoffs: [], lastFrom: "inbound" })).toBe("on");
  });

  it("asks for a reply until somebody of the team has written", () => {
    // The bot's "I've told the team" is the last message then.
    expect(groupOf({ state: "human_active", handoffs: [open], lastFrom: "outbound" })).toBe("reply");
    expect(groupOf({ state: "human_active", handoffs: [taken], lastFrom: "outbound" })).toBe("off");
    expect(groupOf({ state: "handoff_requested", handoffs: [open], lastFrom: "outbound" })).toBe("reply");
  });

  it("asks again when the customer writes and the bot is off", () => {
    expect(groupOf({ state: "human_active", handoffs: [taken], lastFrom: "inbound" })).toBe("reply");
    expect(groupOf({ state: "human_active", handoffs: [], lastFrom: "inbound" })).toBe("reply");
  });

  it("doesn't wait for a chat that the team began, or for a request that is settled", () => {
    expect(groupOf({ state: "human_active", handoffs: [], lastFrom: "outbound" })).toBe("off");
    expect(groupOf({ state: "human_active", handoffs: [done], lastFrom: "outbound" })).toBe("off");
  });

  it("knows that a request alone doesn't silence the bot", () => {
    expect([isBotOn("bot_active"), isBotOn("handoff_requested"), isBotOn("human_active")]).toEqual([true, true, false]);
  });
});

describe("days and times in Pakistan", () => {
  // 1:30 am on 2 January there.
  const now = new Date("2027-01-01T20:30:00Z");

  it("names the day", () => {
    expect(dayOf("2027-01-01T19:10:00Z", now)).toBe("Today");
    expect(dayOf("2027-01-01T18:50:00Z", now)).toBe("Yesterday");
    expect(dayOf("2026-12-28T12:00:00Z", now)).toBe("28 Dec 2026");
    expect(dayOf("2027-01-01T12:00:00Z", new Date("2027-01-09T12:00:00Z"))).toBe("1 Jan");
    expect(clockOf("2027-01-01T12:05:00Z")).toBe("5:05 pm");
  });

  it("puts messages under their day, in order", () => {
    const at = (occurredAt: string) => ({ occurredAt });
    expect(byDay([at("2027-01-01T10:00:00Z"), at("2027-01-01T11:00:00Z"), at("2027-01-01T20:00:00Z")], now).map(({ day, messages }) => [day, messages.length])).toEqual([["Yesterday", 2], ["Today", 1]]);
    expect(byDay([], now)).toEqual([]);
  });

  it("says what became of a message", () => {
    expect(deliveryNote("sent", "2027-01-01T20:29:00Z", now)).toBeNull();
    expect(deliveryNote(null, "2027-01-01T20:29:00Z", now)).toBeNull();
    expect(deliveryNote("failed", "2027-01-01T20:29:00Z", now)).toEqual({ text: "Not delivered", bad: true });
    expect(deliveryNote("pending", "2027-01-01T20:29:30Z", now)).toEqual({ text: "Sending…", bad: false });
    expect(deliveryNote("pending", "2027-01-01T20:20:00Z", now)).toEqual({ text: "May not have arrived", bad: true });
  });
});
