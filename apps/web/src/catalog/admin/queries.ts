import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { productImagePublicUrl } from "@/lib/supabase/service";
import { loadHolds, setAsideOf } from "../../orders/holds";
import { readStoredSuggestion, type StoredSuggestion } from "../image-suggestions";
import { notedIn, sizesOf } from "../last-piece";
import { readAllProducts, readStoreFields, readWithStoreColumns, type StoreColumns } from "./catalog-data";
import type { InventoryRow } from "./inventory";
import type { CsvProduct } from "./product-csv";
import { LOW_STOCK, categoriesOf, filterProducts, paginate, sortProducts, type AdminProductSummary, type ListParams, type Page, type ProductStatus } from "./product-list";
import { compareSizes } from "./validation";

export { PRODUCT_STATUSES, type AdminProductSummary, type ProductStatus } from "./product-list";

export type AdminProductImage = {
  id: string;
  storagePath: string;
  url: string;
  sortOrder: number;
  // A "photo coming soon" picture, which goes when a real photo comes.
  sample: boolean;
  aiStatus: "pending" | "complete" | "failed";
  suggestion: StoredSuggestion | null;
};
export type AdminProductVariant = { id: string; sizeLabel: string; normalizedSize: string; stockQty: number; variantSku: string | null };

export type AdminProduct = {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  color: string | null;
  material: string | null;
  styleTags: string[];
  aliases: string[];
  pricePkr: number;
  compareAtPricePkr: number | null;
  featured: boolean;
  styleGroup: string | null;
  status: ProductStatus;
  updatedAt: string;
  totalStock: number;
  images: AdminProductImage[];
  variants: AdminProductVariant[];
  // The size that was noted for the last piece (catalog/last-piece.ts).
  notedSize: string | null;
};

type ProductRow = StoreColumns & {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  color: string | null;
  material: string | null;
  style_tags: string[];
  aliases: string[];
  price_pkr: number;
  status: ProductStatus;
  updated_at: string;
  product_images: { id: string; storage_path: string; sort_order: number; extraction_status: AdminProductImage["aiStatus"]; ai_attributes: unknown }[];
  product_variants: { id: string; size_label: string; normalized_size: string; stock_qty: number; variant_sku: string | null }[];
};

const productSelect =
  "id, sku, name, description, category, color, material, style_tags, aliases, price_pkr, status, updated_at, product_images(id, storage_path, sort_order, extraction_status, ai_attributes), product_variants(id, size_label, normalized_size, stock_qty, variant_sku)";

function sortImages(images: ProductRow["product_images"]): AdminProductImage[] {
  return [...images]
    .sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id))
    .map((image) => ({
      id: image.id,
      storagePath: image.storage_path,
      url: productImagePublicUrl(image.storage_path),
      sortOrder: image.sort_order,
      sample: (image.ai_attributes as { sample?: unknown } | null)?.sample === true,
      aiStatus: image.extraction_status,
      suggestion: image.extraction_status === "complete" ? readStoredSuggestion(image.ai_attributes) : null,
    }));
}

const sumStock = (variants: readonly { stock_qty: number }[]) => variants.reduce((sum, variant) => sum + variant.stock_qty, 0);

type SummaryRow = Pick<ProductRow, "id" | "sku" | "name" | "category" | "color" | "price_pkr" | "status" | "updated_at"> & {
  created_at: string;
  product_variants: { normalized_size: string; stock_qty: number }[];
};

// One page of products matching the filters, and every category there is. Photos are only read for that page.
export async function listAdminProducts(params: ListParams): Promise<{ page: Page<AdminProductSummary>; categories: string[]; totalProducts: number }> {
  const rows = await readAllProducts<SummaryRow>("id, sku, name, category, color, price_pkr, status, created_at, updated_at, product_variants(normalized_size, stock_qty)");
  const products = rows.map((row): AdminProductSummary => {
    const sizes = sizesOf(row.product_variants);
    return {
      id: row.id,
      sku: row.sku,
      name: row.name,
      category: row.category,
      color: row.color,
      pricePkr: row.price_pkr,
      ...readStoreFields(row),
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      thumbnailUrl: null,
      sizeCount: sizes.length,
      sizesInStock: sizes.filter((size) => size.stock_qty > 0).length,
      totalStock: sumStock(sizes),
      lowStock: sizes.some((size) => size.stock_qty <= LOW_STOCK),
    };
  });
  const page = paginate(sortProducts(filterProducts(products, params), params.sort), params.page);
  const thumbnails = await loadThumbnails(page.items.map((product) => product.id));
  return {
    page: { ...page, items: page.items.map((product) => ({ ...product, thumbnailUrl: thumbnails.get(product.id) ?? null })) },
    categories: categoriesOf(products),
    totalProducts: products.length,
  };
}

// The first real photo of each. A sample picture ("photo coming soon") doesn't count: those get the website's drawing.
export async function loadThumbnails(productIds: string[]): Promise<Map<string, string>> {
  if (!productIds.length) return new Map();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select("id, product_images(storage_path, sample:ai_attributes->sample)")
    .in("id", productIds)
    .order("sort_order", { referencedTable: "product_images" })
    .order("id", { referencedTable: "product_images" })
    .returns<{ id: string; product_images: { storage_path: string; sample: unknown }[] }[]>();
  if (error) throw new Error(`Could not load product photos: ${error.message}`);
  return new Map(
    data.flatMap((row) => {
      const photo = row.product_images.find((image) => image.sample !== true);
      return photo ? [[row.id, productImagePublicUrl(photo.storage_path)] as const] : [];
    }),
  );
}

export async function getAdminProduct(productId: string): Promise<AdminProduct | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await readWithStoreColumns(productSelect, (columns) => supabase.from("products").select(columns).eq("id", productId).maybeSingle<ProductRow>());
  if (error) {
    if (error.code === "22P02") return null; // not a UUID
    throw new Error(`Could not load product: ${error.message}`);
  }
  if (!data) return null;

  return {
    id: data.id,
    sku: data.sku,
    name: data.name,
    description: data.description,
    category: data.category,
    color: data.color,
    material: data.material,
    styleTags: data.style_tags,
    aliases: data.aliases,
    pricePkr: data.price_pkr,
    ...readStoreFields(data),
    status: data.status,
    updatedAt: data.updated_at,
    totalStock: sumStock(data.product_variants),
    images: sortImages(data.product_images),
    variants: [...data.product_variants]
      .sort((a, b) => compareSizes(a.normalized_size, b.normalized_size))
      .map((variant) => ({
        id: variant.id,
        sizeLabel: variant.size_label,
        normalizedSize: variant.normalized_size,
        stockQty: variant.stock_qty,
        variantSku: variant.variant_sku,
      })),
    notedSize: notedIn(data.product_variants)?.noted.size_label ?? null,
  };
}

// Every product with its sizes, for the CSV export.
export async function listProductsForExport(): Promise<CsvProduct[]> {
  type Row = Omit<ProductRow, "updated_at" | "product_images" | "product_variants"> & { product_variants: Omit<ProductRow["product_variants"][number], "id">[] };
  const rows = await readAllProducts<Row>(
    "id, sku, name, description, category, color, material, style_tags, aliases, price_pkr, status, product_variants(size_label, normalized_size, stock_qty, variant_sku)",
  );
  return rows
    .map((row) => ({
      sku: row.sku,
      name: row.name,
      description: row.description,
      category: row.category,
      color: row.color,
      material: row.material,
      styleTags: row.style_tags,
      aliases: row.aliases,
      pricePkr: row.price_pkr,
      ...readStoreFields(row),
      status: row.status,
      variants: row.product_variants.map((variant) => ({
        sizeLabel: variant.size_label,
        normalizedSize: variant.normalized_size,
        stockQty: variant.stock_qty,
        variantSku: variant.variant_sku,
      })),
    }))
    .sort((a, b) => a.sku.localeCompare(b.sku, "en", { numeric: true }));
}

// Every size of every product that isn't archived, by product code.
export async function listInventory(): Promise<InventoryRow[]> {
  type Row = { id: string; sku: string; name: string; color: string | null; price_pkr: number; status: "draft" | "active"; product_variants: { id: string; size_label: string; normalized_size: string; stock_qty: number }[] };
  const [rows, holds] = await Promise.all([
    readAllProducts<Row>("id, sku, name, color, price_pkr, status, product_variants(id, size_label, normalized_size, stock_qty)", { column: "status", in: ["draft", "active"] }),
    loadHolds(await createSupabaseServerClient()),
  ]);
  return rows
    .sort((a, b) => a.sku.localeCompare(b.sku, "en", { numeric: true }))
    .flatMap((row) => {
      const setAside = setAsideOf(row.id, row.product_variants.map((variant) => ({ size: variant.size_label, normalizedSize: variant.normalized_size, stockQty: variant.stock_qty })), holds);
      return sizesOf(row.product_variants)
        .sort((a, b) => compareSizes(a.normalized_size, b.normalized_size))
        .map((variant) => ({
          variantId: variant.id,
          productId: row.id,
          name: row.name,
          sku: row.sku,
          color: row.color,
          status: row.status,
          sizeLabel: variant.size_label,
          pricePkr: row.price_pkr,
          stockQty: variant.stock_qty,
          setAside: setAside.get(variant.normalized_size) ?? 0,
        }));
    });
}
