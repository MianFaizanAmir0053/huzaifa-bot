import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { readPosState, readTillItems } from "./store";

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
