import { describe, expect, it } from "vitest";
import { countSteps, type StepRow } from "./steps";

const row = (values: Partial<StepRow> = {}): StepRow => ({ status: "draft", summary_fingerprint: null, placed_at: null, shipped_at: null, delivered_at: null, ...values });
const AT = "2026-12-01T10:00:00+00:00";

describe("countSteps", () => {
  it.each<[string, Partial<StepRow>, number[]]>([
    ["only started", {}, [1, 0, 0, 0]],
    ["got the account numbers", { summary_fingerprint: "a1b2c3" }, [1, 1, 0, 0]],
    ["the team looks for the size first", { summary_fingerprint: "size:a1b2c3" }, [1, 0, 0, 0]],
    ["paid", { status: "placed", summary_fingerprint: "a1b2c3", placed_at: AT }, [1, 1, 1, 0]],
    ["cash on delivery, without account numbers", { status: "placed", placed_at: AT }, [1, 1, 1, 0]],
    ["payment received", { status: "confirmed", placed_at: AT }, [1, 1, 1, 0]],
    ["packed", { status: "packed", placed_at: AT }, [1, 1, 1, 0]],
    ["dispatched", { status: "shipped", placed_at: AT, shipped_at: AT }, [1, 1, 1, 1]],
    ["delivered", { status: "delivered", placed_at: AT, delivered_at: AT }, [1, 1, 1, 1]],
    ["cancelled before paying", { status: "cancelled", summary_fingerprint: "a1b2c3" }, [1, 1, 0, 0]],
    ["cancelled after paying", { status: "cancelled", placed_at: AT }, [1, 1, 1, 0]],
    ["cancelled on its way", { status: "cancelled", placed_at: AT, shipped_at: AT }, [1, 1, 1, 1]],
  ])("counts one that is %s", (_, values, [started, billed, paid, dispatched]) => {
    expect(countSteps([row(values)])).toEqual({ started, billed, paid, dispatched });
  });

  it("adds them up", () => {
    expect(countSteps([])).toEqual({ started: 0, billed: 0, paid: 0, dispatched: 0 });
    expect(countSteps([row(), row({ summary_fingerprint: "x" }), row({ status: "shipped" })])).toEqual({ started: 3, billed: 2, paid: 1, dispatched: 1 });
  });
});
