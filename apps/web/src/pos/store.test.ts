import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readPosState, readTillItems, savePosReport, type DifferingPosItem } from "./store";

const reopenRestocked = vi.hoisted(() => vi.fn());
vi.mock("../photos/sizes", () => ({ reopenRestocked }));

type Answer = { data: unknown; error: { code: string; message: string } | null };

// A database that gives these two answers.
function database(sync: Answer, report: Answer) {
  const rpc = vi.fn(async () => report);
  const client = { from: () => ({ select: () => ({ maybeSingle: async () => sync }) }), rpc } as unknown as SupabaseClient;
  return { client, rpc };
}
const answer = (data: unknown): Answer => ({ data, error: null });
const failure = (code: string, message: string): Answer => ({ data: null, error: { code, message } });
const lists = { items: 2, unmatched: { count: 0, inStock: 0, items: [] }, stockDiffers: { count: 0, items: [] }, priceDiffers: { count: 0, items: [] } };

describe("savePosReport", () => {
  afterEach(() => vi.restoreAllMocks());
  const report = { readAt: "2026-12-26T12:00:00Z", items: [] };
  const differs = (productId: string, till: number | null, website: number): DifferingPosItem => ({ code: productId.toUpperCase(), name: productId, productId, till, website });
  const sync = (items: DifferingPosItem[], count = items.length) => ({ saved: 1, older: 0, stockChanged: 2, priceChanged: 0, ...lists, stockDiffers: { count, items } });
  const save = async (answered: object, all: DifferingPosItem[] = []) => {
    const rpc = vi.fn(async (name: string) => answer(name === "sync_pos_items" ? answered : { ...lists, stockDiffers: { count: all.length, items: all } }));
    return { saved: await savePosReport({ rpc } as unknown as SupabaseClient, report), rpc };
  };

  it("asks for nothing more while no count differs that could be a noted size", async () => {
    reopenRestocked.mockReset();
    // No piece in the till or only part of one, more of them here, and sizes the owner counts.
    for (const items of [[], [differs("a", 0.5, 0), differs("b", null, 1), differs("c", 1, 3), differs("d", 5, 2)]]) {
      const { saved, rpc } = await save(sync(items));
      expect(saved).toEqual({ ok: true, sync: sync(items) });
      expect(rpc.mock.calls).toEqual([["sync_pos_items", { p_read_at: report.readAt, p_items: [] }]]);
    }
    expect(reopenRestocked).not.toHaveBeenCalled();
  });

  it("takes noted sizes back where the till has more pieces than we do", async () => {
    reopenRestocked.mockReset().mockResolvedValue(["a", "b"]);
    const other = differs("c", 3, 0);
    const { saved } = await save(sync([differs("a", 4, 1), differs("b", 2_000_000, 0), other, differs("d", 9, 5)]));
    expect(reopenRestocked.mock.calls).toEqual([[expect.anything(), new Map([["a", 4], ["b", 999_999], ["c", 3]])]]);
    expect(saved).toEqual({ ok: true, sync: { ...sync([other, differs("d", 9, 5)]), stockChanged: 4 } });
  });

  it("looks at all of them when the answer names only some", async () => {
    reopenRestocked.mockReset().mockResolvedValue(["z"]);
    const named = [differs("a", 5, 2)];
    const { saved, rpc } = await save(sync(named, 2), [...named, differs("z", 4, 1)]);
    expect(rpc.mock.calls[1]).toEqual(["pos_report", { p_limit: null }]);
    expect(reopenRestocked.mock.calls).toEqual([[expect.anything(), new Map([["z", 4]])]]);
    expect(saved).toEqual({ ok: true, sync: { ...sync(named, 1), stockChanged: 3 } });
  });

  it("has saved the report even when that fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    reopenRestocked.mockReset().mockRejectedValue(new Error("connection failure"));
    const answered = sync([differs("a", 4, 1)]);
    expect((await save(answered)).saved).toEqual({ ok: true, sync: answered });
    expect(log).toHaveBeenCalledOnce();
  });
});

describe("readPosState", () => {
  it("says when the shop PC was last heard, and asks for as many names as wanted", async () => {
    const { client, rpc } = database(answer({ heard_at: "2026-12-26T12:00:00Z", changed_at: null }), answer(lists));
    expect(await readPosState(client, 0)).toEqual({ ready: true, heardAt: "2026-12-26T12:00:00Z", changedAt: null, lists });
    expect(rpc).toHaveBeenCalledWith("pos_report", { p_limit: 0 });
  });
  it("knows that nothing came yet", async () => {
    expect(await readPosState(database(answer(null), answer(lists)).client, null)).toMatchObject({ ready: true, heardAt: null });
  });
  it.each([
    ["table", failure("PGRST205", "Could not find the table 'public.pos_sync' in the schema cache"), failure("PGRST202", "Could not find the function public.pos_report(p_limit) in the schema cache")],
    ["function", answer(null), failure("PGRST202", "Could not find the function public.pos_report(p_limit) in the schema cache")],
  ])("isn't ready before the migration (no %s)", async (_, sync, report) => {
    expect(await readPosState(database(sync, report).client, null)).toEqual({ ready: false });
  });
  it("doesn't take another failure for a missing migration", async () => {
    await expect(readPosState(database(failure("42501", "permission denied for table pos_sync"), answer(lists)).client, null)).rejects.toThrow("permission denied");
    await expect(readPosState(database(answer(null), failure("57014", "canceling statement due to statement timeout")).client, null)).rejects.toThrow("timeout");
  });
});

describe("readTillItems", () => {
  it("reads on after the first 1,000", async () => {
    const all = Array.from({ length: 2_000 }, (_, index) => ({ code: `A${index}` }));
    const range = vi.fn((from: number, to: number) => ({ returns: async () => answer(all.slice(from, to + 1)) }));
    const client = { from: () => ({ select: () => ({ order: () => ({ range }) }) }) } as unknown as SupabaseClient;
    expect(await readTillItems(client)).toEqual(all);
    expect(range.mock.calls).toEqual([[0, 999], [1_000, 1_999], [2_000, 2_999]]);
  });
  it("doesn't go on with half of them", async () => {
    const client = { from: () => ({ select: () => ({ order: () => ({ range: () => ({ returns: async () => failure("57014", "statement timeout") }) }) }) }) } as unknown as SupabaseClient;
    await expect(readTillItems(client)).rejects.toThrow("statement timeout");
  });
});
