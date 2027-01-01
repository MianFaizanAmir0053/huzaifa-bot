import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { SupabaseBrainRepository } from "./repository";

vi.mock("../orders/holds", () => ({ loadHolds: async () => new Map(), withoutHeld: (_id: string, sizes: unknown) => sizes }));

describe("loadCatalog", () => {
  it("knows every product, also after the first 1,000", async () => {
    const rows = Array.from({ length: 1_234 }, (_, index) => ({ id: `${index}`, sku: `A${index}`, product_variants: [], product_images: [] }));
    const range = vi.fn((from: number, to: number) => ({ returns: async () => ({ data: rows.slice(from, to + 1), error: null }) }));
    const client = { from: () => ({ select: () => ({ eq: () => ({ order: () => ({ range }) }) }) }) } as unknown as SupabaseClient;
    expect((await new SupabaseBrainRepository(client).loadCatalog()).map(({ sku }) => sku)).toEqual(rows.map(({ sku }) => sku));
    expect(range.mock.calls).toEqual([[0, 999], [1_000, 1_999]]);
  });
});
