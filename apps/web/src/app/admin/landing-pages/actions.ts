"use server";

import { randomUUID } from "node:crypto";
import type { PostgrestError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/auth/admin";
import { PRODUCT_IMAGES_BUCKET } from "@/catalog/admin/catalog-data";
import { PRODUCT_IMAGE_MAX_BYTES, PRODUCT_IMAGE_MIME_TYPES, productImageExtension, type ProductImageMimeType } from "@/catalog/admin/validation";
import { isMissingSchema } from "@/catalog/repository";
import type { ActionState } from "@/components/admin/form-status";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DROPS_MIGRATION } from "@/landing/drops";
import { isLandingImagePathFor, isValidSlug, KARACHI_DATE_TIME, LANDING_MIGRATION, LANDING_SLUG_MAX, landingHref, parseLandingForm, slugify } from "@/landing/pages";
import { forgetLandingPages } from "@/storefront/landing";

// Pages are written as the signed-in owner (RLS checks the admin again); photos go to the public product-images
// bucket under landing/<page id>/, with a signed upload so the bytes never pass through this server.

const MISSING = `Landing pages need the database migration ${LANDING_MIGRATION}. Apply it in Supabase first.`;
const TAKEN = "Another page already uses that address. Pick a different one.";

function failure(error: PostgrestError, fallback: string): ActionState {
  if (isMissingSchema(error)) return { error: MISSING };
  if (error.code === "23505") return { error: TAKEN };
  if (error.code === "23514") return { error: "Something in the form is too long or not allowed. Check the fields and try again." };
  console.error(fallback, { code: error.code, message: error.message });
  return { error: fallback };
}

function afterChange(pageId?: string): void {
  forgetLandingPages();
  revalidatePath("/admin/landing-pages");
  if (pageId) revalidatePath(`/admin/landing-pages/${pageId}`);
  revalidatePath("/", "layout");
}

function withNumber(base: string, n: number): string {
  const suffix = `-${n}`;
  return `${base.slice(0, LANDING_SLUG_MAX - suffix.length).replace(/-+$/, "")}${suffix}`;
}

export async function createLandingPage(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  const typed = String(formData.get("slug") ?? "").trim().toLowerCase();
  if (!title) return { error: "Add a title." };
  if (title.length > 80) return { error: "Keep the title to 80 characters." };
  const base = typed || slugify(title);
  if (!base) return { error: "Add an address using English letters and digits, for example eid-collection." };
  if (!isValidSlug(base)) return { error: "The address can only have lowercase letters, digits and single dashes, like eid-collection." };

  const supabase = await createSupabaseServerClient();
  // A typed address must be free; one made from the title becomes eid-edit-2, eid-edit-3… when it is taken.
  let slug = base;
  if (!typed) {
    const { data: similar, error } = await supabase.from("landing_pages").select("slug").like("slug", `${base}%`).limit(500).returns<{ slug: string }[]>();
    if (error) return failure(error, "Could not create the page. Try again.");
    const used = new Set(similar.map((row) => row.slug));
    for (let n = 2; used.has(slug); n += 1) slug = withNumber(base, n);
  }

  const { data, error } = await supabase.from("landing_pages").insert({ title, slug }).select("id").single<{ id: string }>();
  if (error) return failure(error, "Could not create the page. Try again.");
  afterChange();
  redirect(`/admin/landing-pages/${data.id}`);
}

export async function saveLandingPage(pageId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const { data: current, error: readError } = await supabase.from("landing_pages").select("published_at").eq("id", pageId).maybeSingle<{ published_at: string | null }>();
  if (readError) return failure(readError, "Could not save. Try again.");
  if (!current) return { error: "This page no longer exists." };

  const now = Date.now();
  const parsed = parseLandingForm(formData, { now, currentPublishedAt: current.published_at });
  if (!parsed.ok) return { error: parsed.error };
  const page = parsed.value;

  const fields = {
    title: page.title,
    slug: page.slug,
    eyebrow: page.eyebrow,
    intro: page.intro,
    seo_description: page.seoDescription,
    featured: page.featured,
    product_ids: page.productIds,
    published_at: page.publishedAt?.toISOString() ?? null,
  };
  let { error } = await supabase.from("landing_pages").update({ ...fields, is_drop: page.isDrop }).eq("id", pageId);
  // Before the drops migration there is no is_drop column: the rest still saves, unless it was meant to be a drop.
  if (error && isMissingSchema(error)) {
    if (page.isDrop) return { error: `Drops need the database migration ${DROPS_MIGRATION}. Apply it in Supabase first.` };
    ({ error } = await supabase.from("landing_pages").update(fields).eq("id", pageId));
  }
  if (error) return failure(error, "Could not save. Try again.");
  afterChange(pageId);

  const link = landingHref(page.slug);
  const at = page.publishedAt ? KARACHI_DATE_TIME.format(page.publishedAt) : "";
  if (page.isDrop) {
    if (!page.publishedAt) return { message: `Saved as a draft. Its pieces stay hidden from the store until the drop opens; only you can open ${link}.` };
    if (page.publishedAt.getTime() > now) return { message: `Saved. The countdown is up at ${link}; the drop opens ${at} (Pakistan time).` };
    return { message: `Saved. The drop is open at ${link}.` };
  }
  if (!page.publishedAt) return { message: `Saved as a draft. Only you can open ${link} while you're signed in.` };
  if (page.publishedAt.getTime() > now) return { message: `Saved. ${link} goes live ${at} (Pakistan time).` };
  return { message: `Saved. The page is live at ${link}.` };
}

// ---- Drop sign-ups -----------------------------------------------------------------------------------------------

export type SignupChange = { ok: true; messagedAt: string | null } | { ok: false; error: string };

// The owner messaged this person (or takes that back). Only the time is stored; the message goes from WhatsApp.
export async function markDropSignup(pageId: string, signupId: string, messaged: boolean): Promise<SignupChange> {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const messagedAt = messaged ? new Date().toISOString() : null;
  const { data, error } = await supabase.from("drop_signups").update({ messaged_at: messagedAt }).eq("id", signupId).eq("page_id", pageId).select("id").returns<{ id: string }[]>();
  if (error) {
    console.error("Marking a drop sign-up failed", { code: error.code, message: error.message });
    return { ok: false, error: "Could not save that. Try again." };
  }
  if (!data.length) return { ok: false, error: "That sign-up no longer exists." };
  return { ok: true, messagedAt };
}

// Someone asked to be taken off the list.
export async function removeDropSignup(pageId: string, signupId: string): Promise<SignupChange> {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("drop_signups").delete().eq("id", signupId).eq("page_id", pageId);
  if (error) {
    console.error("Removing a drop sign-up failed", { code: error.code, message: error.message });
    return { ok: false, error: "Could not remove that number. Try again." };
  }
  revalidatePath(`/admin/landing-pages/${pageId}`);
  return { ok: true, messagedAt: null };
}

async function removeStoredFiles(paths: readonly string[]): Promise<void> {
  if (!paths.length) return;
  const { error } = await createSupabaseServiceClient().storage.from(PRODUCT_IMAGES_BUCKET).remove([...paths]);
  // A left-over file costs a little storage, nothing more.
  if (error) console.error("Removing landing page photos failed", { paths, message: error.message });
}

export async function deleteLandingPage(pageId: string): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("landing_pages").delete().eq("id", pageId).select("id").returns<{ id: string }[]>();
  if (error) return failure(error, "Could not delete the page. Try again.");
  if (!data.length) return { error: "This page no longer exists." };

  const folder = `landing/${pageId}`;
  const { data: files } = await createSupabaseServiceClient().storage.from(PRODUCT_IMAGES_BUCKET).list(folder, { limit: 100 });
  await removeStoredFiles((files ?? []).map((file) => `${folder}/${file.name}`));
  afterChange();
  redirect("/admin/landing-pages");
}

export type LandingImageGrant = { ok: true; objectPath: string; signedUrl: string } | { ok: false; error: string };

export async function createLandingImageUpload(pageId: string, mimeType: string, sizeBytes: number): Promise<LandingImageGrant> {
  await requireAdmin();
  if (!PRODUCT_IMAGE_MIME_TYPES.includes(mimeType as ProductImageMimeType)) return { ok: false, error: "Use a JPEG, PNG or WebP image." };
  if (!Number.isInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > PRODUCT_IMAGE_MAX_BYTES) return { ok: false, error: "Images must be 10 MB or smaller." };
  const supabase = await createSupabaseServerClient();
  const { data: page, error } = await supabase.from("landing_pages").select("id").eq("id", pageId).maybeSingle<{ id: string }>();
  if (error || !page) return { ok: false, error: error && isMissingSchema(error) ? MISSING : "Page not found." };

  const objectPath = `landing/${pageId}/${randomUUID()}.${productImageExtension(mimeType as ProductImageMimeType)}`;
  const { data, error: grantError } = await createSupabaseServiceClient().storage.from(PRODUCT_IMAGES_BUCKET).createSignedUploadUrl(objectPath);
  if (grantError) {
    console.error("Landing photo upload grant failed", { pageId, message: grantError.message });
    return { ok: false, error: "Could not start the upload." };
  }
  return { ok: true, objectPath, signedUrl: data.signedUrl };
}

export async function setLandingImage(pageId: string, objectPath: string): Promise<ActionState> {
  await requireAdmin();
  if (!isLandingImagePathFor(pageId, objectPath)) return { error: "Invalid image path." };

  const folder = `landing/${pageId}`;
  const fileName = objectPath.slice(folder.length + 1);
  const { data: objects, error: listError } = await createSupabaseServiceClient().storage.from(PRODUCT_IMAGES_BUCKET).list(folder, { search: fileName, limit: 1 });
  if (listError || !objects?.some((object) => object.name === fileName)) return { error: "The upload didn't reach storage. Try again." };

  const supabase = await createSupabaseServerClient();
  const { data: current, error: readError } = await supabase.from("landing_pages").select("hero_image_path").eq("id", pageId).maybeSingle<{ hero_image_path: string | null }>();
  if (readError) return failure(readError, "Could not save the photo.");
  if (!current) return { error: "This page no longer exists." };
  const { error } = await supabase.from("landing_pages").update({ hero_image_path: objectPath }).eq("id", pageId);
  if (error) return failure(error, "Could not save the photo.");

  if (current.hero_image_path && current.hero_image_path !== objectPath) await removeStoredFiles([current.hero_image_path]);
  afterChange(pageId);
  return { message: "Cover photo saved." };
}

export async function removeLandingImage(pageId: string): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const { data: current, error: readError } = await supabase.from("landing_pages").select("hero_image_path").eq("id", pageId).maybeSingle<{ hero_image_path: string | null }>();
  if (readError) return failure(readError, "Could not remove the photo.");
  if (!current) return { error: "This page no longer exists." };
  if (!current.hero_image_path) return { message: "There's no cover photo." };

  const { error } = await supabase.from("landing_pages").update({ hero_image_path: null }).eq("id", pageId);
  if (error) return failure(error, "Could not remove the photo.");
  await removeStoredFiles([current.hero_image_path]);
  afterChange(pageId);
  return { message: "Cover photo removed." };
}
