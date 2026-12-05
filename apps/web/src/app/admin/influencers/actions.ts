"use server";

import type { PostgrestError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/auth/admin";
import { isMissingSchema } from "@/catalog/repository";
import type { ActionState } from "@/components/admin/form-status";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CODE_MAX, INFLUENCERS_MIGRATION, parseInfluencerForm } from "@/influencers/links";

// Written as the signed-in owner; RLS checks the admin again.

const TAKEN = "Another influencer already uses that code. Pick a different one.";

function failure(error: PostgrestError, fallback: string): ActionState {
  if (isMissingSchema(error)) return { error: `Influencer links need the database migration ${INFLUENCERS_MIGRATION}. Apply it in Supabase first.` };
  if (error.code === "23505") return { error: TAKEN };
  if (error.code === "23514") return { error: "Something in the form is too long or not allowed. Check the fields and try again." };
  console.error(fallback, { code: error.code, message: error.message });
  return { error: fallback };
}

function afterChange(id?: string): void {
  revalidatePath("/admin/influencers");
  if (id) revalidatePath(`/admin/influencers/${id}`);
}

function withNumber(base: string, n: number): string {
  const suffix = `-${n}`;
  return `${base.slice(0, CODE_MAX - suffix.length).replace(/-+$/, "")}${suffix}`;
}

export async function createInfluencer(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = parseInfluencerForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const input = parsed.value;
  const supabase = await createSupabaseServerClient();

  // A typed code must be free; one made from the name becomes ayesha-2, ayesha-3… when it is taken.
  let code = input.code;
  if (!String(formData.get("code") ?? "").trim()) {
    const { data: similar, error } = await supabase.from("influencers").select("code").like("code", `${input.code}%`).limit(500).returns<{ code: string }[]>();
    if (error) return failure(error, "Could not add the influencer. Try again.");
    const used = new Set(similar.map((row) => row.code));
    for (let n = 2; used.has(code); n += 1) code = withNumber(input.code, n);
  }

  const { data, error } = await supabase
    .from("influencers")
    .insert({ name: input.name, code, note: input.note, commission_percent: input.commissionPercent })
    .select("id")
    .single<{ id: string }>();
  if (error) return failure(error, "Could not add the influencer. Try again.");
  afterChange();
  redirect(`/admin/influencers/${data.id}`);
}

export async function saveInfluencer(id: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = parseInfluencerForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const input = parsed.value;
  const active = formData.get("active") === "on";
  const supabase = await createSupabaseServerClient();
  const { data: before, error: readError } = await supabase.from("influencers").select("code").eq("id", id).maybeSingle<{ code: string }>();
  if (readError) return failure(readError, "Could not save. Try again.");
  if (!before) return { error: "This influencer no longer exists." };

  const { error } = await supabase
    .from("influencers")
    .update({ name: input.name, code: input.code, note: input.note, commission_percent: input.commissionPercent, active })
    .eq("id", id);
  if (error) return failure(error, "Could not save. Try again.");
  afterChange(id);
  const notes = [before.code !== input.code ? `Links with the old code (${before.code}) no longer credit them.` : "", active ? "" : "Paused: new visits and orders aren't credited."].filter(Boolean);
  return { message: ["Saved.", ...notes].join(" ") };
}

export async function deleteInfluencer(id: string): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("influencers").delete().eq("id", id).select("id");
  if (error) return failure(error, "Could not delete. Try again.");
  if (!data?.length) return { error: "This influencer no longer exists." };
  afterChange();
  redirect("/admin/influencers");
}
