import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { SupabaseBrainRepository } from "./repository";

type Result = { data: unknown; error: { code?: string; message?: string } | null };

// Just enough of the Supabase client for loadCatalog: every table answers with a fixed result.
function clientWith(tables: Record<string, Result>): SupabaseClient {
  const query = (result: Result) => {
    const chain = { select: () => chain, eq: () => chain, limit: () => chain, returns: () => Promise.resolve(result) };
    return chain;
  };
  return { from: (table: string) => query(tables[table] ?? { data: [], error: null }) } as unknown as SupabaseClient;
}

const product = (id: string) => ({
  id,
  sku: id.toUpperCase(),
  name: `Product ${id}`,
  description: "",
  category: "kurta",
  color: null,
  material: null,
  style_tags: [],
  aliases: [],
  price_pkr: 3000,
  created_at: "2026-12-01T00:00:00Z",
  product_variants: [{ size_label: "M", normalized_size: "m", stock_qty: 2 }],
  product_images: [],
});

const hour = 3_600_000;

describe("the bot's catalog and drops", () => {
  it("leaves out pieces waiting for a drop, and keeps those of a drop that has opened", async () => {
    const repository = new SupabaseBrainRepository(
      clientWith({
        products: { data: [product("a"), product("b"), product("c"), product("d")], error: null },
        landing_pages: {
          data: [
            { product_ids: ["a"], published_at: new Date(Date.now() + hour).toISOString() },
            { product_ids: ["b"], published_at: null },
            { product_ids: ["c"], published_at: new Date(Date.now() - hour).toISOString() },
          ],
          error: null,
        },
      }),
    );
    expect((await repository.loadCatalog()).map((item) => item.id)).toEqual(["c", "d"]);
  });

  it("hides nothing before the drops migration is applied", async () => {
    const repository = new SupabaseBrainRepository(
      clientWith({
        products: { data: [product("a"), product("b")], error: null },
        landing_pages: { data: null, error: { code: "42703", message: "column landing_pages.is_drop does not exist" } },
      }),
    );
    expect((await repository.loadCatalog()).map((item) => item.id)).toEqual(["a", "b"]);
  });
});
