import "server-only";
import { revalidatePath } from "next/cache";
import type { PostgrestError } from "@supabase/supabase-js";
import { isMissingSchema } from "@/catalog/repository";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { forgetStoreCatalog } from "@/storefront/catalog";
import { refreshSearchIndexLater } from "./search-index";

// Shared by the admin's product, import and inventory pages: reading every product, writing the store's newer columns
// before their migration is applied, and what has to happen after a change.

export const STORE_MIGRATION = "202612020001_storefront.sql";
export const PRODUCT_IMAGES_BUCKET = "product-images";

// PostgREST answers at most 1,000 rows per request.
const PAGE = 1_000;
// Ids per filter: they go in the address, which must not grow too long.
const ID_BATCH = 100;

export const batches = <T>(items: readonly T[], size = ID_BATCH): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

export type StoreColumns = { compare_at_price_pkr?: number | null; featured?: boolean; style_group?: string | null };
const STORE_COLUMNS = "compare_at_price_pkr, featured, style_group";

export type StoreFields = { compareAtPricePkr: number | null; featured: boolean; styleGroup: string | null };

export const readStoreFields = (row: StoreColumns): StoreFields => ({
  compareAtPricePkr: row.compare_at_price_pkr ?? null,
  featured: row.featured ?? false,
  styleGroup: row.style_group ?? null,
});

// A read that asks for the store's columns, and again without them when the database doesn't have them yet.
export async function readWithStoreColumns<R extends { error: PostgrestError | null }>(columns: string, read: (columns: string) => PromiseLike<R>): Promise<R> {
  const result = await read(`${columns}, ${STORE_COLUMNS}`);
  return result.error && isMissingSchema(result.error) ? read(columns) : result;
}

// A write with the store's columns. Before their migration they are left out, unless the owner set one: then saving
// without it would quietly lose what they typed.
export async function writeWithStoreFields<R extends { error: PostgrestError | null }>(
  fields: StoreFields,
  write: (columns: StoreColumns) => PromiseLike<R>,
): Promise<{ ok: true; result: R } | { ok: false; error: string }> {
  const result = await write({ compare_at_price_pkr: fields.compareAtPricePkr, featured: fields.featured, style_group: fields.styleGroup });
  if (!result.error || !isMissingSchema(result.error)) return { ok: true, result };
  if (fields.compareAtPricePkr !== null || fields.featured || fields.styleGroup) return { ok: false, error: migrationNeeded("Was price, featured and colour group need") };
  return { ok: true, result: await write({}) };
}

export const migrationNeeded = (what: string) => `${what} the database migration ${STORE_MIGRATION}. Apply it in Supabase first.`;

// Every product (`filter` narrows it), a page of rows at a time.
export async function readAllProducts<Row>(columns: string, filter?: { column: "id" | "sku" | "status"; in: readonly string[] }): Promise<(Row & StoreColumns)[]> {
  const supabase = await createSupabaseServerClient();
  const rows: (Row & StoreColumns)[] = [];
  let withStore = true;
  for (let from = 0; ; from += PAGE) {
    const read = (selected: string) => {
      let query = supabase.from("products").select(selected);
      if (filter) query = query.in(filter.column, [...filter.in]);
      return query.order("id").range(from, from + PAGE - 1).returns<(Row & StoreColumns)[]>();
    };
    let { data, error } = await read(withStore ? `${columns}, ${STORE_COLUMNS}` : columns);
    if (error && withStore && isMissingSchema(error)) {
      withStore = false;
      ({ data, error } = await read(columns));
    }
    if (error) throw new Error(`Could not load products: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

export function describeDatabaseError(error: PostgrestError, fallback: string): string {
  if (error.code === "23505") {
    if (error.message.includes("variant_sku")) return "That variant SKU is already used by another size.";
    if (error.message.includes("sku")) return "Another product already uses this SKU.";
    return "That value is already in use.";
  }
  console.error(fallback, { code: error.code, message: error.message });
  return fallback;
}

// The admin pages, the store's copy of the catalog and meaning search follow an edit.
export function afterCatalogChange(productIds: readonly string[]): void {
  forgetStoreCatalog();
  revalidatePath("/admin/products");
  if (productIds.length === 1) revalidatePath(`/admin/products/${productIds[0]}`);
  else revalidatePath("/admin/products/[id]", "page");
  // Meaning search follows name/description/tag/photo edits (skipped when nothing it uses changed).
  if (productIds.length) for (const batch of batches(productIds)) refreshSearchIndexLater(batch);
}
