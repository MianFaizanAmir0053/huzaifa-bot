import "server-only";
import { readAllProducts } from "@/catalog/admin/catalog-data";
import { isMissingSchema } from "@/catalog/repository";
import { productImagePublicUrl } from "@/lib/supabase/service";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatPhone } from "@/orders/cart";
import type { AdminDropSignup } from "./drops";
import { KARACHI_DATE_TIME, pageState, toLandingPage, type LandingPage, type LandingPageRow, type PickerProduct } from "./pages";
import { readLandingRows } from "./read";

// The admin's reads, as the signed-in owner (RLS lets only admins see the tables).

// `dropsReady`: the drops migration is applied, so a page can be made a drop.
export type AdminPageList = { ok: true; pages: LandingPage[]; dropsReady: boolean } | { ok: false; reason: "missing_schema" };

export async function listLandingPagesForAdmin(): Promise<AdminPageList> {
  const supabase = await createSupabaseServerClient();
  const { data, error, withDrops } = await readLandingRows((columns) =>
    supabase.from("landing_pages").select(columns).order("updated_at", { ascending: false }).limit(500).returns<LandingPageRow[]>(),
  );
  if (error) {
    if (isMissingSchema(error)) return { ok: false, reason: "missing_schema" };
    throw new Error(`Could not load landing pages: ${error.message}`);
  }
  return { ok: true, pages: (data ?? []).map(toLandingPage), dropsReady: withDrops };
}

export async function getLandingPageForAdmin(id: string): Promise<{ page: LandingPage; dropsReady: boolean } | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error, withDrops } = await readLandingRows((columns) => supabase.from("landing_pages").select(columns).eq("id", id).maybeSingle<LandingPageRow>());
  if (error) {
    if (isMissingSchema(error)) return null;
    throw new Error(`Could not load the landing page: ${error.message}`);
  }
  return data ? { page: toLandingPage(data), dropsReady: withDrops } : null;
}

type PickerRow = {
  id: string;
  sku: string;
  name: string;
  color: string | null;
  category: string;
  status: "active" | "draft" | "archived";
  price_pkr: number;
  product_variants: { stock_qty: number }[];
  product_images: { storage_path: string; sort_order: number }[];
};

// Every product that is for sale or still being prepared, for the editor's picker. Archived ones stay out.
export async function loadPickerProducts(): Promise<PickerProduct[]> {
  const rows = await readAllProducts<PickerRow>(
    "id, sku, name, color, category, status, price_pkr, product_variants(stock_qty), product_images(storage_path, sort_order)",
    { column: "status", in: ["active", "draft"] },
  );
  return rows
    .map((row) => {
      const image = [...row.product_images].sort((a, b) => a.sort_order - b.sort_order)[0];
      return {
        id: row.id,
        sku: row.sku,
        name: row.name,
        color: row.color,
        category: row.category,
        status: row.status === "active" ? ("active" as const) : ("draft" as const),
        pricePkr: row.price_pkr,
        image: image ? productImagePublicUrl(image.storage_path) : null,
        inStock: row.product_variants.some((variant) => variant.stock_qty > 0),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.sku.localeCompare(b.sku, "en", { numeric: true }));
}

// ---- Drops -------------------------------------------------------------------------------------------------------

const PAGE = 1_000;
export const SIGNUPS_MAX = 10_000;

type SignupRow = { id: string; phone: string; name: string | null; created_at: string; messaged_at: string | null };

// Everyone who left their number on a drop's countdown, newest first. Null before the drops migration.
export async function listDropSignups(pageId: string): Promise<AdminDropSignup[] | null> {
  const supabase = await createSupabaseServerClient();
  const signups: AdminDropSignup[] = [];
  for (let from = 0; from < SIGNUPS_MAX; from += PAGE) {
    const { data, error } = await supabase
      .from("drop_signups")
      .select("id, phone, name, created_at, messaged_at")
      .eq("page_id", pageId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1)
      .returns<SignupRow[]>();
    if (error) {
      if (isMissingSchema(error)) return null;
      throw new Error(`Could not load the sign-ups: ${error.message}`);
    }
    signups.push(
      ...data.map((row) => ({
        id: row.id,
        phone: row.phone,
        phoneLabel: formatPhone(row.phone),
        name: row.name,
        createdAt: row.created_at,
        messagedAt: row.messaged_at,
        createdLabel: KARACHI_DATE_TIME.format(new Date(row.created_at)),
        messagedLabel: row.messaged_at ? KARACHI_DATE_TIME.format(new Date(row.messaged_at)) : null,
      })),
    );
    if (data.length < PAGE) break;
  }
  return signups;
}

export type HoldingDrop = { id: string; title: string; publishedAt: string | null };

// Drops that keep this product hidden right now: on them, and not open yet.
export async function dropsHoldingProduct(productId: string): Promise<HoldingDrop[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("landing_pages")
    .select("id, title, published_at")
    .eq("is_drop", true)
    .contains("product_ids", [productId])
    .returns<{ id: string; title: string; published_at: string | null }[]>();
  if (error) {
    if (!isMissingSchema(error)) console.error("Could not check drops for a product", { productId, message: error.message });
    return [];
  }
  const now = Date.now();
  return data
    .filter((row) => pageState({ publishedAt: row.published_at }, now) !== "live")
    .map((row) => ({ id: row.id, title: row.title, publishedAt: row.published_at }));
}
