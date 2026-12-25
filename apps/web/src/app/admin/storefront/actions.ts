"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/auth/admin";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { normalizePhone } from "@/lib/phone";
import { StorefrontSettingsSchema } from "@/shop/settings";
import { loadShopSettings, saveShopSettings } from "@/shop/settings-store";
import type { ActionState } from "@/components/admin/form-status";

const LABELS: Record<string, string> = { whatsappNumber: "WhatsApp number", instagramUrl: "Instagram", facebookUrl: "Facebook", tiktokUrl: "TikTok", email: "Email" };

export async function saveStorefrontSettings(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const field = (name: string) => String(formData.get(name) ?? "");
  const whatsapp = field("whatsappNumber").trim();
  const parsed = StorefrontSettingsSchema.safeParse({
    announcement: field("announcement"),
    heroTitle: field("heroTitle"),
    heroText: field("heroText"),
    // "0300 1234567" is fine too.
    whatsappNumber: whatsapp ? (normalizePhone(whatsapp) ?? whatsapp.replace(/[\s+()-]/g, "")) : "",
    email: field("email"),
    instagramUrl: field("instagramUrl"),
    facebookUrl: field("facebookUrl"),
    tiktokUrl: field("tiktokUrl"),
    sizeGuide: field("sizeGuide"),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const name = String(issue?.path[0] ?? "");
    return { error: `${LABELS[name] ?? "Form"}: ${issue?.message ?? "invalid"}` };
  }
  try {
    const client = createSupabaseServiceClient();
    const current = await loadShopSettings(client, { fresh: true });
    await saveShopSettings(client, { ...current, storefront: parsed.data });
  } catch (error) {
    console.error("Saving storefront settings failed", error);
    return { error: "Could not save. Try again." };
  }
  revalidatePath("/", "layout");
  return { message: "Saved. The website shows it within a minute." };
}
