import type { SupabaseClient } from "@supabase/supabase-js";
import { isUnknownSize, letterSize, normalizeSize, UNKNOWN_SIZE_LABEL } from "../catalog/admin/validation";
import { notedIn } from "../catalog/last-piece";
import type { CatalogItem } from "../catalog/search";
import { loadHolds, setAsideOf } from "../orders/holds";
import { isLetterSize, sizePicker } from "../storefront/sizes";
import { MAX_SIZE_LENGTH, PhotoError } from "./types";

// Noting the size of a product's last piece, where the shop hasn't recorded any (catalog/last-piece.ts), and undoing it.
// The till doesn't know sizes: it goes on counting the pieces under the product's code, which "Ask us" keeps. Two sizes
// under one code are left alone by its reports until none is left (sync_pos_items), so the noted size stays until the
// piece is sold, or until new ones arrive (reopenRestocked). Callers check the link's key first.

type Row = { id: string; product_id: string; size_label: string; normalized_size: string; stock_qty: number; variant_sku: string | null };
const COLUMNS = "id, product_id, size_label, normalized_size, stock_qty, variant_sku";

const CHANGED = "This changed in the meantime: somebody noted a size, or the piece was sold. Open the page again to see what is left.";

async function readSizes(client: SupabaseClient, productIds: readonly string[]): Promise<Row[]> {
  const { data, error } = await client.from("product_variants").select(COLUMNS).in("product_id", [...productIds]).returns<Row[]>();
  if (error) throw new Error(`Could not read the sizes: ${error.message}`);
  return data;
}

// Both only while the count is still what it was when the decision was made. False when it isn't any more.
async function recount(client: SupabaseClient, sizeId: string, from: number, to: number): Promise<boolean> {
  const { data, error } = await client.from("product_variants").update({ stock_qty: to }).eq("id", sizeId).eq("stock_qty", from).select("id");
  if (error) throw new Error(`Could not change the count: ${error.message}`);
  return data.length > 0;
}
async function remove(client: SupabaseClient, sizeId: string, count: number): Promise<boolean> {
  const { data, error } = await client.from("product_variants").delete().eq("id", sizeId).eq("stock_qty", count).select("id");
  if (error) throw new Error(`Could not remove the size: ${error.message}`);
  return data.length > 0;
}

const isOrdered = async (client: SupabaseClient, productId: string, rows: readonly Row[]): Promise<boolean> =>
  [...setAsideOf(productId, rows.map((row) => ({ size: row.size_label, normalizedSize: row.normalized_size, stockQty: row.stock_qty })), await loadHolds(client)).values()].some((pieces) => pieces > 0);

// "xl" and "Extra Large" are the size XL, whatever the worker typed. Everything else stays as it is on the label.
function labelFrom(typed: string): string {
  const label = typed.trim().replace(/\s+/g, " ");
  if (!normalizeSize(label) || label.length > MAX_SIZE_LENGTH || isUnknownSize(label)) throw new PhotoError("Type the size as it is on the label.");
  return isLetterSize(label) ? letterSize(label) : label;
}

// Answers the size as it was saved.
export async function noteSize(client: SupabaseClient, productId: string, typed: string): Promise<string> {
  const label = labelFrom(typed);
  const { data: product, error: productError } = await client.from("products").select("sku").eq("id", productId).eq("status", "active").maybeSingle<{ sku: string }>();
  if (productError) throw new Error(`Could not read the product: ${productError.message}`);
  if (!product) throw new PhotoError("That product isn't in the shop any more.");
  const rows = await readSizes(client, [productId]);
  const [unknown, another] = rows;
  const ofTheProduct = (row: Row) => (row.variant_sku ?? product.sku).toUpperCase() === product.sku.toUpperCase();
  if (!unknown || another || !isUnknownSize(unknown.normalized_size) || unknown.stock_qty !== 1 || !ofTheProduct(unknown)) throw new PhotoError(CHANGED);
  if (await isOrdered(client, productId, rows)) throw new PhotoError("A customer has ordered this piece. Tell the shop owner its size.");

  // The size comes first, without the piece: from then on no report of the till changes the product. Then the piece moves.
  const { data: added, error } = await client
    .from("product_variants")
    .insert({ product_id: productId, size_label: label, normalized_size: normalizeSize(label), stock_qty: 0, variant_sku: null })
    .select("id")
    .single<{ id: string }>();
  if (error?.code === "23505") throw new PhotoError(CHANGED);
  if (error) throw new Error(`Could not save the size: ${error.message}`);
  let taken = false;
  try {
    taken = await recount(client, unknown.id, 1, 0);
  } finally {
    if (!taken) await remove(client, added.id, 0);
  }
  // A report of the till in this very moment has found no piece in either, and "Ask us" has it back (reopenRestocked).
  if (!taken || !(await recount(client, added.id, 0, 1))) throw new PhotoError(CHANGED);
  return label;
}

// `label`: the size the worker sees, so that nobody undoes what somebody else has noted since.
export async function undoSize(client: SupabaseClient, productId: string, label: string): Promise<void> {
  const rows = await readSizes(client, [productId]);
  const sizes = notedIn(rows);
  if (!sizes || sizes.noted.normalized_size !== normalizeSize(label)) throw new PhotoError(CHANGED);
  const { unknown, noted } = sizes;
  if (await isOrdered(client, productId, rows)) throw new PhotoError(`A customer has ordered this piece in size ${noted.size_label}. Ask the shop owner to change it.`);
  if (!(await remove(client, noted.id, 1))) throw new PhotoError("This piece has been sold, so there is nothing to undo.");
  // Alone again, "Ask us" follows the till: its next report does the same.
  await recount(client, unknown.id, 0, 1);
}

// The ids go in the address, which must not grow too long.
const AT_ONCE = 50;

// New pieces of a product whose last one had its size noted: nobody knows their sizes, so all of them are "Ask us" again.
// `pieces`: how many the till has of each product. Answers the products that were changed.
export async function reopenRestocked(client: SupabaseClient, pieces: ReadonlyMap<string, number>): Promise<string[]> {
  const ids = [...pieces.keys()];
  const reopened: string[] = [];
  for (let from = 0; from < ids.length; from += AT_ONCE) {
    const batch = ids.slice(from, from + AT_ONCE);
    const rows = await readSizes(client, batch);
    for (const id of batch) {
      const sizes = notedIn(rows.filter((row) => row.product_id === id));
      const count = pieces.get(id)!;
      if (!sizes || count <= sizes.noted.stock_qty || !(await remove(client, sizes.noted.id, sizes.noted.stock_qty))) continue;
      await recount(client, sizes.unknown.id, 0, count);
      reopened.push(id);
    }
  }
  return reopened;
}

const UNKNOWN_PIECE = { size: UNKNOWN_SIZE_LABEL, normalizedSize: normalizeSize(UNKNOWN_SIZE_LABEL), stockQty: 1 };

// The products with one piece left and no size, and those whose last piece had its size noted, by kind and name. One that
// comes in one size only (a cap) isn't among them, nor is a piece that a customer has ordered without a size.
export function lastPieces<Item extends CatalogItem>(items: readonly Item[], guide: string): { item: Item; sizes: string[]; noted: string | null }[] {
  return items
    .flatMap((item) => {
      const [variant, another] = item.variants;
      if (!variant || another || (variant.setAside?.counted ?? variant.stockQty) !== 1) return [];
      if (!variant.last && (!isUnknownSize(variant.normalizedSize) || variant.setAside)) return [];
      const sizes = (sizePicker({ ...item, variants: [UNKNOWN_PIECE] }, guide)?.choices ?? []).map(({ label }) => label);
      return sizes.length ? [{ item, sizes, noted: variant.last ? variant.size : null }] : [];
    })
    .sort((a, b) => a.item.category.localeCompare(b.item.category) || a.item.name.localeCompare(b.item.name) || a.item.sku.localeCompare(b.item.sku, "en", { numeric: true }));
}
