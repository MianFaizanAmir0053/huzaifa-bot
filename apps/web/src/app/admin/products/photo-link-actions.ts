"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/auth/admin";
import type { ActionState } from "@/components/admin/form-status";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { makePhotoKey, removePhotoKey } from "@/photos/link";

export async function makePhotoLink(): Promise<ActionState> {
  await requireAdmin();
  return change(async () => void (await makePhotoKey(createSupabaseServiceClient())), "New link ready.");
}

export async function turnOffPhotoLink(): Promise<ActionState> {
  await requireAdmin();
  return change(() => removePhotoKey(createSupabaseServiceClient()), "The photo link is off.");
}

async function change(work: () => Promise<void>, message: string): Promise<ActionState> {
  try {
    await work();
  } catch (error) {
    console.error("Changing the photo link failed", error instanceof Error ? error.message : error);
    return { error: "Could not change the link. Try again." };
  }
  revalidatePath("/admin/products");
  return { message };
}
