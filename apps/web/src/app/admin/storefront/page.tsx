import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/auth/admin";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { loadShopSettings } from "@/shop/settings-store";
import { saveStorefrontSettings } from "./actions";
import { StorefrontForm } from "./storefront-form";

export const metadata: Metadata = { title: "Online store" };

export default async function StorefrontPage() {
  await requireAdmin();
  // No silent defaults here: saving an empty form over a temporarily unreadable file would erase it.
  const settings = await loadShopSettings(createSupabaseServiceClient(), { fresh: true }).catch(() => null);

  return (
    <main className="admin-main">
      <div className="page-head">
        <h1>Online store</h1>
        <Link className="button-link secondary-link" href="/" target="_blank">View store</Link>
      </div>
      <p className="muted">
        What customers see on the website. The shop name, address, opening hours, delivery charge and policies come from <Link href="/admin/shop">Shop info</Link>; products, prices and stock from <Link href="/admin/products">Products</Link>.
      </p>
      {settings ? (
        <StorefrontForm settings={settings.storefront} action={saveStorefrontSettings} />
      ) : (
        <p className="form-status error" role="alert">Couldn&apos;t load the saved settings right now. Refresh in a moment; nothing was changed.</p>
      )}
    </main>
  );
}
