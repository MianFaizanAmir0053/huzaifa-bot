import { z } from "zod";

// Landing pages: a campaign or collection page with a cover photo, a short story and hand-picked products, at
// /collections/<slug>. Shared by the admin (forms, validation) and the store (what a page shows and when).

export const LANDING_MIGRATION = "202612050001_landing_pages.sql";
export const LANDING_SLUG_MAX = 60;
export const LANDING_PRODUCTS_MAX = 200;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type LandingPage = {
  id: string;
  slug: string;
  title: string;
  eyebrow: string;
  intro: string;
  heroImagePath: string | null;
  seoDescription: string;
  productIds: string[];
  featured: boolean;
  // A drop: its products stay hidden until it goes live, and its link shows a countdown before that.
  isDrop: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type LandingPageRow = {
  id: string;
  slug: string;
  title: string;
  eyebrow: string;
  intro: string;
  hero_image_path: string | null;
  seo_description: string;
  product_ids: string[] | null;
  featured: boolean;
  // Missing until the drops migration is applied.
  is_drop?: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export const LANDING_BASE_COLUMNS = "id, slug, title, eyebrow, intro, hero_image_path, seo_description, product_ids, featured, published_at, created_at, updated_at";
export const LANDING_COLUMNS = `${LANDING_BASE_COLUMNS}, is_drop`;

export function toLandingPage(row: LandingPageRow): LandingPage {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    eyebrow: row.eyebrow,
    intro: row.intro,
    heroImagePath: row.hero_image_path,
    seoDescription: row.seo_description,
    productIds: row.product_ids ?? [],
    featured: row.featured,
    isDrop: row.is_drop ?? false,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function landingHref(slug: string): string {
  return `/collections/${slug}`;
}

// "Eid Collection '27 — Lawn & Silk!" → "eid-collection-27-lawn-and-silk". Empty when nothing Latin is left
// (an Urdu-only title): the admin then asks for an address.
export function slugify(text: string): string {
  const slug = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= LANDING_SLUG_MAX) return slug;
  // Cut at a word break when there is one reasonably close to the limit.
  const cut = slug.slice(0, LANDING_SLUG_MAX);
  const lastDash = cut.lastIndexOf("-");
  return (lastDash >= 20 ? cut.slice(0, lastDash) : cut).replace(/-+$/, "");
}

export function isValidSlug(slug: string): boolean {
  return slug.length > 0 && slug.length <= LANDING_SLUG_MAX && SLUG_PATTERN.test(slug);
}

export type PageState = "draft" | "scheduled" | "live";

export function pageState(page: Pick<LandingPage, "publishedAt">, now = Date.now()): PageState {
  if (!page.publishedAt) return "draft";
  return new Date(page.publishedAt).getTime() > now ? "scheduled" : "live";
}

// Pakistan keeps UTC+5 all year (no daylight saving), so the shop's clock is a fixed offset from UTC.
const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;

// For <input type="datetime-local">: "2027-03-30T21:00" in Pakistan time.
export function toKarachiInput(iso: string): string {
  return new Date(new Date(iso).getTime() + PKT_OFFSET_MS).toISOString().slice(0, 16);
}

export function fromKarachiInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00+05:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export const KARACHI_DATE_TIME = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Karachi" });
// "Friday 11 December at 8:00 pm", a launch time on the store. Server-side only: browsers can word it differently.
export const KARACHI_LAUNCH = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Karachi" });
// "Fri 11 Dec, 8:00 pm", for cards.
export const KARACHI_LAUNCH_SHORT = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Karachi" });

// The page's products in the shop's order, sold-out ones after the rest. Products that are no longer for sale
// (archived, deleted, still drafts) aren't in `items` and simply drop out.
export function pageItems<T extends { id: string }>(productIds: readonly string[], items: readonly T[], inStock: (item: T) => boolean): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const picked: T[] = [];
  for (const id of productIds) {
    const item = byId.get(id);
    if (!item || seen.has(id)) continue;
    seen.add(id);
    picked.push(item);
  }
  return [...picked.filter(inStock), ...picked.filter((item) => !inStock(item))];
}

export function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

// A one-line summary for search engines and link previews, cut at a word.
export function excerpt(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}

export function isLandingImagePathFor(pageId: string, path: string): boolean {
  if (!UUID_PATTERN.test(pageId)) return false;
  const prefix = `landing/${pageId}/`;
  if (!path.startsWith(prefix)) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp)$/.test(path.slice(prefix.length));
}

// ---- Admin form ----------------------------------------------------------------------------------------------

// A product as the editor's picker lists it.
export type PickerProduct = {
  id: string;
  sku: string;
  name: string;
  color: string | null;
  category: string;
  status: "active" | "draft";
  pricePkr: number;
  image: string | null;
  inStock: boolean;
};

export type PublishMode = "draft" | "live" | "scheduled";

export type LandingPageInput = {
  title: string;
  slug: string;
  eyebrow: string;
  intro: string;
  seoDescription: string;
  featured: boolean;
  isDrop: boolean;
  productIds: string[];
  // When the page goes live; null keeps it a draft.
  publishedAt: Date | null;
};

const FormSchema = z.object({
  title: z.string().trim().min(1, "Add a title.").max(80, "Keep the title to 80 characters."),
  slug: z.string().trim().toLowerCase().max(LANDING_SLUG_MAX, `Keep the address to ${LANDING_SLUG_MAX} characters.`),
  eyebrow: z.string().trim().max(40, "Keep the small line above the title to 40 characters."),
  intro: z.string().trim().max(2000, "Keep the text to 2,000 characters."),
  seoDescription: z.string().trim().max(160, "Keep the search description to 160 characters."),
});

export type ParsedLandingForm = { ok: true; value: LandingPageInput } | { ok: false; error: string };

// The editor's fields, checked. A live page keeps the moment it first went live, so saving it again doesn't
// make it look new; `currentPublishedAt` is what the page has now.
export function parseLandingForm(formData: FormData, options: { now?: number; currentPublishedAt?: string | null } = {}): ParsedLandingForm {
  const now = options.now ?? Date.now();
  const text = (name: string) => String(formData.get(name) ?? "");
  const parsed = FormSchema.safeParse({ title: text("title"), slug: text("slug"), eyebrow: text("eyebrow"), intro: text("intro"), seoDescription: text("seoDescription") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };

  const slug = parsed.data.slug || slugify(parsed.data.title);
  if (!slug) return { ok: false, error: "Add an address for the page, using English letters and digits (for example eid-collection)." };
  if (!isValidSlug(slug)) return { ok: false, error: "The address can only have lowercase letters, digits and single dashes, like eid-collection." };

  let productIds: string[] = [];
  const rawIds = text("productIds");
  if (rawIds) {
    let list: unknown;
    try {
      list = JSON.parse(rawIds);
    } catch {
      return { ok: false, error: "The product list couldn't be read. Reload the page and try again." };
    }
    if (!Array.isArray(list) || !list.every((id) => typeof id === "string" && UUID_PATTERN.test(id))) {
      return { ok: false, error: "The product list couldn't be read. Reload the page and try again." };
    }
    productIds = [...new Set(list as string[])];
  }
  if (productIds.length > LANDING_PRODUCTS_MAX) return { ok: false, error: `A page can show up to ${LANDING_PRODUCTS_MAX} products.` };

  const mode = text("publishMode") as PublishMode;
  let publishedAt: Date | null;
  if (mode === "draft") {
    publishedAt = null;
  } else if (mode === "live") {
    const current = options.currentPublishedAt ? new Date(options.currentPublishedAt) : null;
    publishedAt = current && current.getTime() <= now ? current : new Date(now);
  } else if (mode === "scheduled") {
    const at = fromKarachiInput(text("publishAt"));
    if (!at) return { ok: false, error: "Pick the date and time the page should go live." };
    if (at.getTime() <= now + 60_000) return { ok: false, error: "Pick a time in the future, or choose “Live now”." };
    publishedAt = at;
  } else {
    return { ok: false, error: "Choose whether the page is a draft, live or scheduled." };
  }

  return {
    ok: true,
    value: {
      title: parsed.data.title,
      slug,
      eyebrow: parsed.data.eyebrow,
      intro: parsed.data.intro,
      seoDescription: parsed.data.seoDescription,
      featured: formData.get("featured") === "on",
      isDrop: formData.get("isDrop") === "on",
      productIds,
      publishedAt,
    },
  };
}
