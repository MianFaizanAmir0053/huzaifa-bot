import { describe, expect, it } from "vitest";
import type { PosProblem } from "./problem";
import { candelaStatus } from "./status";

const now = Date.parse("2027-02-10T12:00:00Z");
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
const status = (heard: number | null, more: { problem?: [PosProblem["kind"], number]; hasKey?: boolean; open?: boolean } = {}) =>
  candelaStatus({
    heardAt: heard === null ? null : ago(heard),
    problem: more.problem ? { kind: more.problem[0], at: ago(more.problem[1]) } : null,
    hasKey: more.hasKey ?? true,
    isOpen: () => more.open ?? true,
    now,
  });

describe("candelaStatus", () => {
  it("is connected while reports come in, and says when the last one came", () => {
    expect(status(3)).toEqual({ tone: "ok", title: "Candela connected", lastUpdate: { ago: "3 min ago", at: "10 Feb, 4:57 pm" } });
  });

  it("calls silence an error while the shop is open, and normal while it is closed", () => {
    expect(status(180)).toMatchObject({ tone: "error", title: "No updates from Candela", lastUpdate: { ago: "3 h ago" } });
    expect(status(180).steps).toHaveLength(2);
    expect(status(180, { open: false })).toMatchObject({ tone: "off", title: "Candela paused" });
  });

  it("isn't connected before the first report, unless one was refused", () => {
    expect(status(null)).toEqual({ tone: "off", title: "Candela not connected yet", lastUpdate: null });
    expect(status(null, { hasKey: false }).tone).toBe("off");
    expect(status(null, { problem: ["key", 1] })).toMatchObject({ tone: "error", title: "Candela's key is wrong", lastUpdate: null });
  });

  it.each(["format", "save", "arrivals"] as const)("shows that the last report failed (%s), until a good one comes", (kind) => {
    expect(status(2, { problem: [kind, 1] }).tone).toBe("error");
    expect(status(1, { problem: [kind, 2] }).tone).toBe("ok");
  });

  it("names the wrong key only when nothing else comes in: a stranger can send one too", () => {
    expect(status(4, { problem: ["key", 1] }).tone).toBe("ok");
    expect(status(20, { problem: ["key", 1] }).title).toBe("Candela's key is wrong");
  });

  it("says when the website has lost its own key", () => expect(status(1, { hasKey: false })).toMatchObject({ tone: "error", title: "The website's Candela key is missing" }));
});
