"use server";

import { redirect } from "next/navigation";
import { findOrderToken } from "@/storefront/orders";

export type TrackState = { error?: string };

export async function trackOrder(_previous: TrackState, formData: FormData): Promise<TrackState> {
  let token: string | null;
  try {
    token = await findOrderToken(String(formData.get("number") ?? "").slice(0, 20), String(formData.get("phone") ?? "").slice(0, 30));
  } catch (error) {
    console.error("Order lookup failed", error instanceof Error ? error.message : error);
    return { error: "We couldn't look that up right now. Please try again." };
  }
  if (!token) return { error: "No order matches that number and phone. Check both and try again." };
  redirect(`/order/${token}`);
}
