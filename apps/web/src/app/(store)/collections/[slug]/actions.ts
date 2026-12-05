"use server";

import { headers } from "next/headers";
import { isMissingSchema } from "@/catalog/repository";
import { cleanSignupName } from "@/landing/drops";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { formatPhone, normalizePhone } from "@/orders/cart";
import { clientHash } from "@/storefront/orders";

export type NotifyState = { error?: string; joined?: string; opened?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Anyone can call this. The database checks again that the drop is still to come and limits sign-ups per address.
export async function joinDropList(pageId: string, _previous: NotifyState, formData: FormData): Promise<NotifyState> {
  if (!UUID.test(pageId)) return { error: "This list isn't open." };
  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  // A field people never see; only scripts fill it in. They are told it worked and nothing is saved.
  if (String(formData.get("website") ?? "")) return { joined: phone ? formatPhone(phone) : "your number" };
  if (!phone) return { error: "Enter a mobile number like 0300 1234567. For a number outside Pakistan, start with + and the country code." };

  const { data, error } = await createSupabaseServiceClient().rpc("join_drop_list", {
    p_page_id: pageId,
    p_phone: phone,
    p_name: cleanSignupName(formData.get("name")),
    p_client_hash: clientHash(await headers()),
  });
  if (error) {
    if (isMissingSchema(error)) return { error: "This list isn't open yet. Please check back soon." };
    console.error("Drop sign-up failed", { code: error.code, message: error.message });
    return { error: "We couldn't save your number. Please try again." };
  }
  switch (data) {
    case "joined":
      return { joined: formatPhone(phone) };
    case "live":
      return { opened: true };
    case "too_many":
      return { error: "Too many sign-ups from this connection. Please try again in an hour." };
    case "full":
      return { error: "The list for this drop is full. Please check back when it opens." };
    default:
      return { error: "This list isn't open any more." };
  }
}
