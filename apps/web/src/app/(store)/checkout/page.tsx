import type { Metadata } from "next";
import { getShop } from "@/storefront/catalog";
import { CheckoutForm } from "./checkout-form";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default async function CheckoutPage() {
  const { storefront, payment } = await getShop();
  return (
    <main className="wrap checkout">
      <h1>Checkout</h1>
      <CheckoutForm enabled={storefront.checkoutEnabled} cod={storefront.codEnabled} bankTransfer={Boolean(storefront.bankDetails)} paymentNote={payment} whatsappNumber={storefront.whatsappNumber} />
    </main>
  );
}
