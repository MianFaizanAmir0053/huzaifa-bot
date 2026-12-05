"use server";

import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { parseRefCookie, REF_COOKIE } from "@/influencers/links";
import { creditWebOrder } from "@/influencers/store";
import { forgetStoreCatalog, getShop } from "@/storefront/catalog";
import { mergeLines, parseCartJson, parseCheckout, type CheckoutField } from "@/storefront/checkout";
import { alertOwner, clientHash, placeWebOrder } from "@/storefront/orders";

export type CheckoutState = {
  errors?: Partial<Record<CheckoutField, string>>;
  error?: string;
  // The bag on screen is out of date: price it again.
  refreshCart?: number;
  order?: { token: string; number: number };
};

// Anyone can call this, so everything is checked here and again in the database, which sets every price itself.
export async function placeOrder(_previous: CheckoutState, formData: FormData): Promise<CheckoutState> {
  // A field people never see; only scripts fill it in.
  if (String(formData.get("website") ?? "")) return { error: "We couldn't place your order. Please try again." };

  const lines = parseCartJson(formData.get("cart"));
  const token = z.uuid().safeParse(formData.get("token"));
  const expected = z.coerce.number().int().min(0).safeParse(formData.get("expected"));
  if (!lines || !token.success || !expected.success) return { error: "Your bag couldn't be read. Reload the page and try again." };
  if (!lines.length) return { error: "Your bag is empty." };

  const parsed = parseCheckout(formData);
  if (!parsed.ok) return { errors: parsed.errors, error: "Check the highlighted fields." };

  const shop = await getShop();
  if (!shop.storefront.checkoutEnabled) return { error: "Online ordering is switched off right now. Please message us to order." };
  const allowed = { cod: shop.storefront.codEnabled, bank_transfer: Boolean(shop.storefront.bankDetails) };
  if (!allowed[parsed.details.payment]) return { errors: { payment: "Choose how you want to pay." }, error: "Check the highlighted fields." };

  const result = await placeWebOrder({
    lines,
    details: parsed.details,
    pricing: { deliveryFeePkr: shop.deliveryFeePkr, freeDeliveryFromPkr: shop.freeDeliveryFromPkr },
    expectedItemsTotalPkr: expected.data,
    clientToken: token.data,
    clientHash: clientHash(await headers()),
  });
  if (!result.ok) {
    if (result.refreshCart) forgetStoreCatalog();
    return { error: result.error, refreshCart: result.refreshCart ? Date.now() : undefined };
  }

  if (!result.duplicate) {
    const itemCount = mergeLines(lines).reduce((sum, line) => sum + line.quantity, 0);
    after(() => alertOwner({ number: result.number, totalPkr: result.totalPkr, details: parsed.details, itemCount }));
  }
  // The influencer whose link the customer came through in the last 30 days, if any. Also on a retried checkout,
  // in case the first try didn't get that far; an order is only ever credited once.
  const referral = parseRefCookie((await cookies()).get(REF_COOKIE)?.value);
  if (referral) after(() => creditWebOrder(result.token, referral.influencerId));
  return { order: { token: result.token, number: result.number } };
}
