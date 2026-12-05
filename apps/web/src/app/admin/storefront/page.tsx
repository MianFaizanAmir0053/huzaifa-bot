import { CircleAlert, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/auth/admin";
import { LinkButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { loadShopSettings } from "@/shop/settings-store";
import { saveStorefrontSettings } from "./actions";
import { StorefrontForm } from "./storefront-form";

export const metadata: Metadata = { title: "Online store" };

const linkClass = "font-medium text-foreground underline underline-offset-4 hover:text-primary";

export default async function StorefrontPage() {
  await requireAdmin();
  // No silent defaults here: saving an empty form over a temporarily unreadable file would erase it.
  const settings = await loadShopSettings(createSupabaseServiceClient(), { fresh: true }).catch(() => null);

  return (
    <PageBody>
      <PageHeader
        title="Online store"
        description={
          <>
            What customers see on the website. The shop name, address, opening hours, delivery charge and policies come from <Link className={linkClass} href="/admin/shop">Shop info</Link>; products, prices and stock from <Link className={linkClass} href="/admin/products">Products</Link>.
          </>
        }
        actions={<LinkButton variant="outline" href="/" target="_blank"><ExternalLink aria-hidden="true" /> View store</LinkButton>}
      />
      {settings ? (
        <StorefrontForm settings={settings.storefront} action={saveStorefrontSettings} />
      ) : (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription className="text-destructive">Couldn&apos;t load the saved settings right now. Refresh in a moment; nothing was changed.</AlertDescription>
        </Alert>
      )}
    </PageBody>
  );
}
