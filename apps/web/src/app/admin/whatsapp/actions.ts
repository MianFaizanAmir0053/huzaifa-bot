"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/auth/admin";
import type { ActionState } from "@/components/admin/form-status";
import { getGatewaySession, requestGatewayPairingCode, sendGatewayCommand, sendGatewayMessage, type GatewayResult, type GatewaySession } from "@/gateway/admin-client";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { saveAdminNumber, saveWebsiteNumber } from "@/shop/numbers";

export async function refreshGatewaySession(): Promise<GatewayResult<GatewaySession>> {
  await requireAdmin();
  return getGatewaySession();
}

export async function runGatewayCommand(command: "logout" | "reinitialize"): Promise<{ ok: boolean; reason?: string }> {
  await requireAdmin();
  if (command !== "logout" && command !== "reinitialize") return { ok: false, reason: "bad_command" };
  const result = await sendGatewayCommand(command);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export async function requestPairingCode(phoneNumber: string): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  await requireAdmin();
  const digits = phoneNumber.replace(/\D/g, "").replace(/^0(?=3\d{9}$)/, "92");
  if (!/^[1-9]\d{7,14}$/.test(digits)) return { ok: false, error: "Enter the bot number with country code, e.g. 923001234567." };
  return requestGatewayPairingCode(digits);
}

export async function saveAdminNumberAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  try {
    const state = await saveAdminNumber(createSupabaseServiceClient(), String(formData.get("adminNumber") ?? ""), sendGatewayMessage);
    revalidatePath("/admin/whatsapp");
    return state;
  } catch (error) {
    console.error("Saving the admin number failed", error);
    return { error: "Could not save. Try again." };
  }
}

// The website's WhatsApp buttons open the chat with the bot. Which number that is, the gateway says, not the page.
export async function putBotOnWebsite(): Promise<ActionState> {
  await requireAdmin();
  const session = await getGatewaySession();
  const botNumber = session.ok && session.data.state === "ready" ? session.data.phoneNumber : undefined;
  if (!botNumber) return { error: "The bot isn't connected right now. Nothing was changed." };
  try {
    await saveWebsiteNumber(createSupabaseServiceClient(), botNumber);
  } catch (error) {
    console.error("Saving the website's number failed", error);
    return { error: "Could not save. Try again." };
  }
  revalidatePath("/", "layout");
  return { message: "Done. The website's buttons open this number within a minute." };
}
